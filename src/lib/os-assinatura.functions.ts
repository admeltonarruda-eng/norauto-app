// Assinatura da O.S. pelo link enviado (mecânico executor e responsável Norauto). Endpoints públicos:
// o próprio link (token aleatório de 64 caracteres, com prazo) é a autorização; nada além da O.S. do link é lido.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { conteudoAssinado, situacaoAssinatura, type PapelAssinatura } from "@/lib/os-assinatura";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);

async function sha256Hex(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function carregar(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: a } = await db.from("manut_os_assinaturas")
    .select("id,os_id,papel,nome,expira_em,assinado_em,assinado_nome,revogado_em,conteudo_hash").eq("token", token).maybeSingle();
  if (!a) return null;
  const { data: os } = await db.from("manut_os")
    .select("id,numero,tipo,status,planos,categoria,descricao,aberta_em,concluida_em,km_abertura,km_fechamento,mecanico,lider,fornecedor,veiculo_id,contract_id")
    .eq("id", a.os_id).maybeSingle();
  if (!os) return null;
  const [{ data: v }, { data: itens }, { data: compra }, { data: c }] = await Promise.all([
    db.from("manut_veiculos").select("placa,modelo").eq("id", os.veiculo_id).maybeSingle(),
    db.from("manut_os_itens").select("plano_codigo,ordem,codigo,descricao,feito").eq("os_id", os.id).order("ordem"),
    db.from("manut_os_compra_itens").select("tipo,descricao,quantidade,unidade,ordem").eq("os_id", os.id).order("ordem"),
    os.contract_id ? db.from("contracts").select("contratada,numero_contrato,cnpj").eq("id", os.contract_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const raiz = String(c?.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const { data: logo } = raiz.length === 8 ? await db.from("cliente_logos").select("logo_url").eq("cnpj_raiz", raiz).maybeSingle() : { data: null };
  return { db, a, os, v, itens: itens ?? [], compra: compra ?? [], c, logo: logo?.logo_url ?? null };
}

export const dadosAssinaturaOs = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: TOKEN }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r) return { encontrado: false as const };
    const { a, os, v, itens, compra, c, logo } = r;
    return {
      encontrado: true as const,
      situacao: situacaoAssinatura(a),
      papel: a.papel as PapelAssinatura, nome: a.nome, expira_em: a.expira_em,
      assinado_em: a.assinado_em, assinado_nome: a.assinado_nome, conteudo_hash: a.conteudo_hash,
      os: {
        numero: os.numero, tipo: os.tipo, status: os.status, planos: os.planos ?? [], categoria: os.categoria, descricao: os.descricao,
        aberta_em: os.aberta_em, concluida_em: os.concluida_em, km_abertura: os.km_abertura, km_fechamento: os.km_fechamento,
        mecanico: os.mecanico, lider: os.lider, fornecedor: os.fornecedor,
      },
      veiculo: v ? { placa: v.placa, modelo: v.modelo } : null,
      contrato: c ? { contratada: c.contratada, numero_contrato: c.numero_contrato, logo } : null,
      itens: itens.map((i) => ({ plano_codigo: i.plano_codigo, codigo: i.codigo, descricao: i.descricao, feito: i.feito })),
      compra: compra.map((i) => ({ tipo: i.tipo, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade })),
    };
  });

export const assinarOs = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    token: TOKEN,
    nome: z.string().trim().min(3).max(120),
    documento: z.string().trim().max(40).optional(),
    assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000),
    declaracao: z.literal(true),
  }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r) throw new Error("Link de assinatura não encontrado.");
    const sit = situacaoAssinatura(r.a);
    if (sit === "assinado") throw new Error("Esta O.S. já foi assinada por este link.");
    if (sit === "cancelado") throw new Error("Este link foi cancelado. Peça um novo link à Norauto.");
    if (sit === "expirado") throw new Error("Este link venceu. Peça um novo link à Norauto.");
    if (r.os.status === "cancelada") throw new Error("Esta O.S. foi cancelada.");
    const papel = r.a.papel as PapelAssinatura;
    const conteudo = conteudoAssinado({
      numero: r.os.numero, placa: r.v?.placa ?? null, tipo: r.os.tipo, km_fechamento: r.os.km_fechamento, mecanico: r.os.mecanico,
      itens: r.itens, compra: r.compra.map((i) => ({ tipo: i.tipo, descricao: i.descricao, quantidade: Number(i.quantidade) })),
    }, papel, data.nome);
    const hash = await sha256Hex(`${conteudo}|${data.assinatura}`);
    const { getRequestIP, getRequestHeader } = await import("@tanstack/react-start/server");
    const agora = new Date().toISOString();
    const { data: upd, error } = await r.db.from("manut_os_assinaturas").update({
      assinado_em: agora, assinado_nome: data.nome, assinado_documento: data.documento || null, assinatura_png: data.assinatura,
      conteudo_hash: hash, ip: getRequestIP({ xForwardedFor: true }) ?? null, user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
    }).eq("id", r.a.id).is("assinado_em", null).is("revogado_em", null).gt("expira_em", agora).select("id");
    if (error) { console.error("assinarOs", error); throw new Error("Não foi possível registrar a assinatura. Tente de novo."); }
    if (!upd?.length) throw new Error("Este link não está mais disponível para assinatura.");
    return { ok: true, assinado_em: agora, conteudo_hash: hash };
  });
