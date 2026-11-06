import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  codigoVerificacao, conteudoCanonico, montarConteudo, numeroDocumentoModelo, podeEmitirOficial, proximaVersao,
  URL_VERIFICACAO_BASE, type ConteudoDocumento, type ItemFrota, type ModeloFrota, type PecaVidaUtil,
} from "@/lib/vida-util";

const PERFIS_EMISSAO = ["admin", "gestor", "gerente_geral"];

async function sha256Hex(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Confere a senha do próprio usuário (confirmação de identidade no ato da assinatura). */
async function senhaConfere(email: string, senha: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Configuração de login indisponível no servidor.");
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  });
  return r.ok;
}

/**
 * Emite e assina eletronicamente a versão OFICIAL do anexo de vida útil de um modelo de veículo
 * de um contrato. O conteúdo é montado aqui a partir do banco (não do navegador), recebe número,
 * versão, hash SHA-256 e código de verificação, e fica gravado sem possibilidade de alteração.
 */
export const emitirAnexoOficial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      contractId: z.string().uuid(),
      modeloId: z.string().uuid(),
      nome: z.string().trim().min(3).max(120),
      cargo: z.string().trim().min(2).max(120),
      local: z.string().trim().min(2).max(80),
      empresa: z.string().trim().min(3).max(160),
      condicoes: z.array(z.string().trim().max(2000)).max(30),
      assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000),
      senha: z.string().min(1).max(200),
      declaracao: z.literal(true),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    const email = (claims as { email?: string }).email;
    if (!email) throw new Error("Sua conta não tem e-mail para confirmar a assinatura.");

    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role as string));
    if (!PERFIS_EMISSAO.some((r) => rs.has(r))) throw new Error("Seu perfil não pode emitir o anexo oficial.");

    if (!(await senhaConfere(email, data.senha))) throw new Error("Senha incorreta. A assinatura não foi registrada.");

    // Leituras com o perfil do usuário: confirmam o acesso ao contrato (filial).
    const [{ data: contrato }, { data: itens }, { data: modelo }, { data: pecas }] = await Promise.all([
      supabase.from("contracts").select("id,numero_contrato,contratada,cnpj,objeto,data_inicio,data_vencimento").eq("id", data.contractId).maybeSingle(),
      supabase.from("contrato_frota").select("*").eq("contract_id", data.contractId),
      supabase.from("frota_modelos").select("*").eq("id", data.modeloId).maybeSingle(),
      supabase.from("frota_vida_util").select("*").eq("modelo_id", data.modeloId),
    ]);
    // Tabela própria do contrato (alteração conforme contrato) prevalece sobre o padrão do modelo.
    const { data: proprias } = await supabase.from("contrato_frota_vida_util").select("*")
      .eq("contract_id", data.contractId).eq("modelo_id", data.modeloId);
    if (!contrato) throw new Error("Contrato não encontrado ou sem acesso.");
    const m = modelo as unknown as ModeloFrota | null;
    const its = ((itens ?? []) as unknown as ItemFrota[]).filter((i) => i.modelo_id === data.modeloId);
    const ps = (proprias?.length ? proprias : pecas ?? []) as unknown as PecaVidaUtil[];
    const regra = podeEmitirOficial(m ?? undefined, ps, its);
    if (!regra.pode || !m) throw new Error(regra.motivo ?? "Não é possível emitir.");

    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: anteriores, error: vErr } = await db
      .from("contrato_frota_documentos").select("versao").eq("contract_id", contrato.id).eq("modelo_id", m.id);
    if (vErr) throw new Error(vErr.message);
    const versao = proximaVersao((anteriores ?? []).map((d) => d.versao));

    const agora = new Date();
    const emitidoEm = new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10); // data de Brasília
    const base = montarConteudo({
      versao, minuta: false, emitidoEm, local: data.local, signatario: { nome: data.nome, cargo: data.cargo }, empresaNorauto: data.empresa,
      contrato: { id: contrato.id, numero: contrato.numero_contrato, cliente: contrato.contratada, cnpj: contrato.cnpj, objeto: contrato.objeto, inicio: contrato.data_inicio, fim: contrato.data_vencimento },
      itens: its, modelos: new Map([[m.id, m]]), pecasPorModelo: new Map([[m.id, ps]]),
      condicoes: data.condicoes, modeloId: m.id, numero: numeroDocumentoModelo(contrato.numero_contrato, m, versao),
    });
    const hash = await sha256Hex(conteudoCanonico(base));
    const codigo = codigoVerificacao(crypto.getRandomValues(new Uint8Array(12)));
    const conteudo: ConteudoDocumento = {
      ...base,
      assinatura: {
        nome: data.nome, cargo: data.cargo, email, assinadoEm: agora.toISOString(), codigo, hash, imagem: data.assinatura,
        urlVerificacao: `${URL_VERIFICACAO_BASE}/${codigo}`,
      },
    };

    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const ip = req?.headers.get("cf-connecting-ip") ?? req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const ua = req?.headers.get("user-agent")?.slice(0, 300) ?? null;

    const { data: row, error } = await db.from("contrato_frota_documentos").insert({
      contract_id: contrato.id, modelo_id: m.id, versao, numero: conteudo.numero, minuta: false, oficial: true,
      signatario_nome: data.nome, signatario_cargo: data.cargo, local_emissao: data.local, conteudo: conteudo as never,
      emitido_por: userId, emitido_em: agora.toISOString(), hash_sha256: hash, codigo_verificacao: codigo,
      assinatura_imagem: data.assinatura, assinado_por: userId, assinado_em: agora.toISOString(), assinatura_ip: ip, assinatura_user_agent: ua,
    }).select("id").single();
    if (error) {
      if (error.code === "23505") throw new Error("Outra emissão deste anexo acabou de acontecer. Atualize a tela e tente de novo.");
      throw new Error(error.message);
    }
    return { id: row.id, conteudo };
  });

/** Consulta pública de autenticidade pelo código impresso no anexo. Devolve só dados de identificação. */
export const verificarAnexo = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ codigo: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/) }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: d } = await db
      .from("contrato_frota_documentos")
      .select("contract_id,modelo_id,versao,numero,signatario_nome,signatario_cargo,assinado_em,hash_sha256,conteudo")
      .eq("codigo_verificacao", data.codigo).eq("oficial", true).maybeSingle();
    if (!d) return { encontrado: false as const };
    const { data: novas } = await db
      .from("contrato_frota_documentos").select("numero,assinado_em")
      .eq("contract_id", d.contract_id).eq("modelo_id", d.modelo_id!).eq("oficial", true).gt("versao", d.versao)
      .order("versao", { ascending: false }).limit(1);
    const c = d.conteudo as unknown as ConteudoDocumento;
    return {
      encontrado: true as const,
      numero: d.numero,
      contrato: c.contrato.numero,
      cliente: c.contrato.cliente,
      modelo: c.escopo?.modeloNome ?? null,
      signatario: d.signatario_nome,
      cargo: d.signatario_cargo,
      assinadoEm: d.assinado_em,
      hash: d.hash_sha256,
      substituidoPor: novas?.[0] ? { numero: novas[0].numero, em: novas[0].assinado_em } : null,
    };
  });
