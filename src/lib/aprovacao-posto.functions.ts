import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canonico, validarDecisao, DECISAO_LABEL, podeAssinarPagamento } from "@/lib/aprovacao-posto";
import { carregarFatura, carregarFontes, montarAnalise } from "@/lib/aprovacao-posto-dados";

async function sha256Hex(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function senhaConfere(email: string, senha: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Configuração de login indisponível no servidor.");
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha }),
  });
  return r.ok;
}
const codigo = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(b, (x) => abc[x % abc.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
};

/**
 * Assinatura do gerente geral no relatório de aprovação de pagamento da fatura do posto.
 * A conferência é refeita aqui a partir do banco (não do navegador); o conteúdo assinado recebe hash e código e fica imutável.
 */
export const aprovarPagamentoPosto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    faturaId: z.string().uuid(),
    decisao: z.enum(["aprovado", "aprovado_parcial", "reprovado"]),
    valorAprovado: z.number().min(0).max(100_000_000),
    sugeridoVisto: z.number().min(0),
    justificativa: z.string().trim().max(2000),
    nome: z.string().trim().min(3).max(120),
    cargo: z.string().trim().min(2).max(120),
    assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000),
    senha: z.string().min(1).max(200),
    declaracao: z.literal(true),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    const email = (claims as { email?: string }).email;
    if (!email) throw new Error("Sua conta não tem e-mail para confirmar a assinatura.");
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!podeAssinarPagamento((roles ?? []).map((r) => r.role))) throw new Error("Só o gerente geral ou o administrador pode assinar a aprovação de pagamento.");
    if (!(await senhaConfere(email, data.senha))) throw new Error("Senha incorreta. A assinatura não foi registrada.");

    // Acesso à fatura conferido com o perfil do usuário; fontes lidas por completo (todas as filiais) para a conferência não depender do filtro do topo.
    const fat = await carregarFatura(supabase, data.faturaId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const fontes = await carregarFontes(db, fat.fatura, fat.itens);
    const analise = montarAnalise({ ...fat, ...fontes });
    if (Math.abs(analise.totais.sugeridoAprovar - data.sugeridoVisto) > 0.005)
      throw new Error("A conferência mudou desde que a tela foi aberta (novos lançamentos ou correções). Atualize a tela e confira de novo.");
    const { nfLiberaAprovacao } = await import("@/lib/nf-posto");
    if (!nfLiberaAprovacao(fat.fatura.nf_situacao, data.decisao))
      throw new Error("Anexe e confira a nota fiscal do posto antes de aprovar o pagamento (só a reprovação dispensa a nota).");
    const erro = validarDecisao({ decisao: data.decisao, valorAprovado: data.valorAprovado, justificativa: data.justificativa }, analise.totais);
    if (erro) throw new Error(erro);

    const agora = new Date();
    const cod = codigo();
    const base = {
      tipo: "aprovacao_pagamento_posto", versao: 1,
      fatura: {
        id: fat.fatura.id, arquivo: fat.fatura.arquivo_nome, posto: fat.posto?.nome ?? fat.fatura.emitente_nome, cnpj: fat.fatura.emitente_cnpj,
        nota_fiscal: fat.fatura.nota_fiscal, periodo_inicio: fat.fatura.periodo_inicio, periodo_fim: fat.fatura.periodo_fim, importada_em: fat.fatura.created_at,
      },
      analise,
      decisao: { decisao: data.decisao, rotulo: DECISAO_LABEL[data.decisao], valor_aprovado: Math.round(data.valorAprovado * 100) / 100, justificativa: data.justificativa || null },
      assinante: { nome: data.nome, cargo: data.cargo, email, user_id: userId },
      assinado_em: agora.toISOString(), codigo: cod,
    };
    const hash = await sha256Hex(canonico(base));
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const ip = req?.headers.get("cf-connecting-ip") ?? req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const ua = req?.headers.get("user-agent")?.slice(0, 300) ?? null;
    const { data: row, error } = await db.from("frota_fatura_aprovacoes").insert({
      fatura_id: fat.fatura.id, filial_id: fat.fatura.filial_id, decisao: data.decisao,
      valor_fatura: analise.totais.fatura, valor_sugerido: analise.totais.sugeridoAprovar, valor_aprovado: base.decisao.valor_aprovado,
      valor_glosa: Math.round((analise.totais.fatura - base.decisao.valor_aprovado) * 100) / 100, justificativa: data.justificativa || null,
      conteudo: base as never, hash_sha256: hash, codigo_verificacao: cod, assinatura_imagem: data.assinatura,
      assinante_nome: data.nome, assinante_cargo: data.cargo, assinante_email: email, assinado_por: userId, assinado_em: agora.toISOString(),
      assinatura_ip: ip, assinatura_user_agent: ua,
    }).select("id").single();
    if (error) {
      if (error.code === "23505") throw new Error("Esta fatura já tem aprovação assinada.");
      throw new Error(error.message);
    }
    return { id: row.id, codigo: cod, hash };
  });
