// Assinatura da ficha de EPI/uniformes pelo link enviado ao colaborador (WhatsApp). Endpoints públicos:
// o próprio link (token aleatório de 64 caracteres, com prazo) é a autorização; só a ficha do link é lida.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { conteudoAssinadoEpi, cpfConfere, situacaoLink, termoResponsabilidade, type EntregaAssinada } from "@/lib/epi";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);

async function sha256Hex(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function carregar(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: a } = await db.from("epi_assinaturas")
    .select("id,colaborador_id,entregas,nome,expira_em,assinado_em,assinado_nome,revogado_em,conteudo_hash").eq("token", token).maybeSingle();
  if (!a) return null;
  const [{ data: c }, { data: ents }] = await Promise.all([
    db.from("sgg_colaboradores").select("id,nome,cpf,funcao,matricula,empresa,filial_id").eq("id", a.colaborador_id).maybeSingle(),
    db.from("epi_entregas").select("id,colaborador_id,categoria,item_nome,ca_numero,quantidade,tamanho,entregue_em,motivo,troca_prevista").in("id", a.entregas),
  ]);
  if (!c) return null;
  const entregas = (ents ?? []).filter((e) => e.colaborador_id === c.id) as unknown as (EntregaAssinada & { troca_prevista: string | null })[];
  return { db, a, c, entregas };
}

export const dadosAssinaturaEpi = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: TOKEN }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    // Link cancelado não mostra mais dados do colaborador.
    if (!r || r.a.revogado_em) return { encontrado: false as const };
    const { db, a, c, entregas } = r;
    const { data: filial } = c.filial_id ? await db.from("filiais").select("nome").eq("id", c.filial_id).maybeSingle() : { data: null };
    const cpf = String(c.cpf ?? "").replace(/\D/g, "");
    return {
      encontrado: true as const,
      situacao: situacaoLink(a),
      expira_em: a.expira_em, assinado_em: a.assinado_em, assinado_nome: a.assinado_nome, conteudo_hash: a.conteudo_hash,
      // CPF mascarado: o colaborador digita o número completo para assinar.
      colaborador: { nome: c.nome, funcao: c.funcao, matricula: c.matricula, empresa: c.empresa, filial: filial?.nome ?? null,
        cpf_mascarado: cpf.length === 11 ? `***.${cpf.slice(3, 6)}.***-${cpf.slice(9)}` : null, pede_cpf: cpf.length === 11 },
      termo: termoResponsabilidade(c.empresa),
      entregas: entregas.sort((x, y) => x.entregue_em.localeCompare(y.entregue_em)).map((e) => ({
        id: e.id, categoria: e.categoria, item_nome: e.item_nome, ca_numero: e.ca_numero, quantidade: Number(e.quantidade),
        tamanho: e.tamanho, entregue_em: e.entregue_em, motivo: e.motivo, troca_prevista: e.troca_prevista,
      })),
    };
  });

export const assinarEpi = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    token: TOKEN,
    nome: z.string().trim().min(3).max(120),
    documento: z.string().trim().max(20).optional(),
    assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000),
    declaracao: z.literal(true),
  }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r) throw new Error("Link de assinatura não encontrado.");
    const sit = situacaoLink(r.a);
    if (sit === "assinado") throw new Error("Esta ficha já foi assinada por este link.");
    if (sit === "cancelado") throw new Error("Este link foi cancelado. Peça um novo link ao responsável.");
    if (sit === "expirado") throw new Error("Este link venceu. Peça um novo link ao responsável.");
    if (!r.entregas.length) throw new Error("Não há itens nesta ficha.");
    if (!cpfConfere(r.c.cpf, data.documento)) throw new Error("O CPF digitado não confere com o cadastro.");
    const conteudo = conteudoAssinadoEpi({ nome: r.c.nome, cpf: r.c.cpf, empresa: r.c.empresa }, r.entregas, data.nome);
    const hash = await sha256Hex(`${conteudo}|${data.assinatura}`);
    const { getRequestIP, getRequestHeader } = await import("@tanstack/react-start/server");
    const agora = new Date().toISOString();
    const { data: upd, error } = await r.db.from("epi_assinaturas").update({
      assinado_em: agora, assinado_nome: data.nome, assinado_documento: (data.documento ?? "").replace(/\D/g, "") || null, assinatura_png: data.assinatura,
      conteudo_hash: hash, ip: getRequestIP({ xForwardedFor: true }) ?? null, user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
    }).eq("id", r.a.id).is("assinado_em", null).is("revogado_em", null).gt("expira_em", agora).select("id");
    if (error) { console.error("assinarEpi", error); throw new Error("Não foi possível registrar a assinatura. Tente de novo."); }
    if (!upd?.length) throw new Error("Este link não está mais disponível para assinatura.");
    return { ok: true, assinado_em: agora, conteudo_hash: hash };
  });
