// Envio de holerite/folha/ponto para assinatura individual. O envio exige login com permissão de editar a folha do
// colaborador (mesmo sigilo por perfil e filial); a página pública usa o token de 64 caracteres como autorização.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { conteudoAssinadoRh, mensagemLembrete, situacaoLembrete, mensagemWhatsapp, PRAZO_LINK_DIAS, proximoStatus, telefoneWhatsapp, TIPO_LABEL, urlAssinaturaRh, competenciaBr, type TipoDoc } from "@/lib/rh-assinatura-docs";
import { cpfConfere } from "@/lib/epi";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);
const GATEWAY = "https://connector-gateway.lovable.dev/whatsapp";
/** Modelo de mensagem aprovado pela Meta: corpo com {{1}} nome, {{2}} documento e competência, {{3}} link. */
export const TEMPLATE_WHATSAPP = "rh_documento_assinatura";

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (t: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const novoToken = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);

/** Aplica status do WhatsApp já recebidos antes de o envio gravar o id da mensagem. */
export async function reconciliarStatusWhatsapp(db: any, messageId: string) {
  const { data: evs } = await db.from("whatsapp_webhook_events").select("id,payload").eq("event", "whatsapp.status").is("processed_at", null).limit(50);
  for (const ev of evs ?? []) {
    const sts = ev.payload?.entry?.[0]?.changes?.[0]?.value?.statuses ?? [];
    if (!sts.some((s: any) => s?.id === messageId)) continue;
    await aplicarStatus(db, sts);
    await db.from("whatsapp_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("id", ev.id);
  }
}

/** Retorna true quando todos os status do lote acharam a mensagem correspondente. */
export async function aplicarStatus(db: any, statuses: any[]): Promise<boolean> {
  let todos = true;
  for (const s of statuses) {
    if (!s?.id || !s?.status) continue;
    const { data: d, error } = await db.from("rh_envio_documentos").select("id,whatsapp_status,whatsapp_status_em").eq("whatsapp_message_id", s.id).maybeSingle();
    if (error) throw error;
    if (!d) { todos = false; continue; }
    const novo = proximoStatus(d.whatsapp_status, s.status);
    const em = s.timestamp ? new Date(Number(s.timestamp) * 1000).toISOString() : d.whatsapp_status_em;
    const erro = Array.isArray(s.errors) && s.errors.length ? s.errors.map((e: any) => `${e.code ?? ""} ${e.title ?? e.message ?? ""}`.trim()).join("; ").slice(0, 500) : undefined;
    if (novo === d.whatsapp_status && !erro) continue;
    const { error: e2 } = await db.from("rh_envio_documentos").update({ whatsapp_status: novo, whatsapp_status_em: novo === d.whatsapp_status ? d.whatsapp_status_em : em, ...(erro ? { whatsapp_erro: erro } : {}) }).eq("id", d.id);
    if (e2) throw e2;
  }
  return todos;
}

export const statusWhatsappRh = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async () => ({
  automatico: Boolean(process.env["WHATSAPP_API_KEY"] && process.env["LOVABLE_API_KEY"]), modelo: TEMPLATE_WHATSAPP,
}));

export const enviarDocumentoRh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), lembrete: z.boolean().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: doc, error } = await context.supabase.from("rh_envio_documentos")
      .select("id,colaborador_id,tipo,competencia,token,expira_em,enviado_em,assinado_em,revogado_em,whatsapp_status,lembretes_enviados,ultimo_lembrete_em").eq("id", data.id).maybeSingle();
    if (error || !doc) throw new Error("Documento não encontrado ou sem acesso.");
    const { data: pode } = await context.supabase.rpc("rh_folha_colaborador", { _colaborador: doc.colaborador_id, _acao: "editar" });
    if (!pode) throw new Error("Você não tem permissão para enviar documentos deste colaborador.");
    if (doc.assinado_em) throw new Error("Este documento já foi assinado.");
    if (doc.revogado_em) throw new Error("Este documento foi cancelado.");
    // Lembrete só para quem precisa (mesma regra da tela); o reenvio comum continua livre.
    const lembrete = Boolean(data.lembrete && doc.enviado_em);
    if (data.lembrete && !lembrete) throw new Error("Este documento ainda não foi enviado.");
    if (lembrete && !situacaoLembrete(doc).precisa) throw new Error("Este colaborador ainda não precisa de novo aviso.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: c } = await db.from("sgg_colaboradores").select("nome,telefone").eq("id", doc.colaborador_id).maybeSingle();
    if (!c) throw new Error("Colaborador não encontrado.");
    const tel = telefoneWhatsapp(c.telefone);
    if (!tel) throw new Error("Colaborador sem celular válido no cadastro. Atualize o telefone e tente de novo.");
    const agora = new Date();
    const vigente = doc.token && doc.expira_em && new Date(doc.expira_em) > agora;
    const token = vigente ? doc.token! : novoToken();
    const expira = vigente ? doc.expira_em! : new Date(agora.getTime() + PRAZO_LINK_DIAS * 864e5).toISOString();
    const url = urlAssinaturaRh(token);
    const tipo = doc.tipo as TipoDoc;
    const lov = process.env["LOVABLE_API_KEY"], wa = process.env["WHATSAPP_API_KEY"];
    const base = lembrete
      ? { token, expira_em: expira, telefone: tel, ultimo_lembrete_em: agora.toISOString(), lembretes_enviados: doc.lembretes_enviados + 1 }
      : { token, expira_em: expira, telefone: tel, enviado_em: agora.toISOString(), enviado_por: context.userId };
    if (!lov || !wa) {
      const { error: e } = await db.from("rh_envio_documentos").update({ ...base, envio_canal: "link" }).eq("id", doc.id).is("assinado_em", null);
      if (e) throw new Error("Não foi possível registrar o envio.");
      return { canal: "link" as const, lembrete, wa_url: `https://wa.me/${tel}?text=${encodeURIComponent((lembrete ? mensagemLembrete : mensagemWhatsapp)(c.nome, tipo, doc.competencia, url))}` };
    }
    const resp = await fetch(`${GATEWAY}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${lov}`, "X-Connection-Api-Key": wa, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: tel, type: "template", template: { name: TEMPLATE_WHATSAPP, language: { code: "pt_BR" },
        components: [{ type: "body", parameters: [{ type: "text", text: c.nome.split(/\s+/)[0] }, { type: "text", text: `${TIPO_LABEL[tipo]} ${competenciaBr(doc.competencia)}` }, { type: "text", text: url }] }] } }),
    });
    const corpo = await resp.text();
    if (!resp.ok) {
      console.error(`WhatsApp send failed [${resp.status}]: ${corpo}`);
      await db.from("rh_envio_documentos").update({ ...base, envio_canal: "whatsapp", whatsapp_status: "failed", whatsapp_erro: `${resp.status}: ${corpo}`.slice(0, 500) }).eq("id", doc.id);
      throw new Error(`O WhatsApp recusou o envio (${resp.status}). Confira se o modelo de mensagem "${TEMPLATE_WHATSAPP}" está aprovado.`);
    }
    const msgId = (JSON.parse(corpo) as { messages?: { id: string }[] }).messages?.[0]?.id ?? null;
    const { error: e } = await db.from("rh_envio_documentos").update({ ...base, envio_canal: "whatsapp", whatsapp_message_id: msgId, whatsapp_status: "accepted", whatsapp_status_em: agora.toISOString(), whatsapp_erro: null }).eq("id", doc.id);
    if (e) throw new Error("Mensagem enviada, mas o registro falhou. Não reenvie; avise o administrador.");
    if (msgId) await reconciliarStatusWhatsapp(db, msgId);
    return { canal: "whatsapp" as const, lembrete };
  });

export const cancelarDocumentoRh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: doc } = await context.supabase.from("rh_envio_documentos").select("id,colaborador_id").eq("id", data.id).maybeSingle();
    if (!doc) throw new Error("Documento não encontrado ou sem acesso.");
    const { data: pode } = await context.supabase.rpc("rh_folha_colaborador", { _colaborador: doc.colaborador_id, _acao: "editar" });
    if (!pode) throw new Error("Sem permissão.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await db.from("rh_envio_documentos").update({ revogado_em: new Date().toISOString() }).eq("id", doc.id).is("assinado_em", null);
    return { ok: true };
  });

async function carregar(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: d } = await db.from("rh_envio_documentos").select("*").eq("token", token).maybeSingle();
  if (!d) return null;
  const { data: c } = await db.from("sgg_colaboradores").select("nome,cpf,matricula,funcao,empresa").eq("id", d.colaborador_id).maybeSingle();
  return c ? { db, d, c } : null;
}
const situacao = (d: { assinado_em: string | null; revogado_em: string | null; expira_em: string | null }) =>
  d.assinado_em ? "assinado" : d.revogado_em ? "cancelado" : !d.expira_em || new Date(d.expira_em) <= new Date() ? "expirado" : "pendente";

export const dadosAssinaturaRh = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: TOKEN }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r || r.d.revogado_em) return { encontrado: false as const };
    const { db, d, c } = r;
    const sit = situacao(d);
    const { data: s } = sit === "pendente" || sit === "assinado" ? await db.storage.from("rh-documentos-assinatura").createSignedUrl(d.storage_path, 3600) : { data: null };
    const cpf = String(c.cpf ?? "").replace(/\D/g, "");
    return { encontrado: true as const, situacao: sit, tipo: d.tipo as TipoDoc, competencia: d.competencia, expira_em: d.expira_em, assinado_em: d.assinado_em, assinado_nome: d.assinado_nome, conteudo_hash: d.conteudo_hash,
      pdf_url: s?.signedUrl ?? null,
      colaborador: { nome: c.nome, funcao: c.funcao, matricula: c.matricula, empresa: c.empresa, cpf_mascarado: cpf.length === 11 ? `***.${cpf.slice(3, 6)}.***-${cpf.slice(9)}` : null, pede_cpf: cpf.length === 11 } };
  });

export const assinarDocumentoRh = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    token: TOKEN, nome: z.string().trim().min(3).max(120), documento: z.string().trim().max(20).optional(),
    assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000), declaracao: z.literal(true),
  }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r) throw new Error("Link de assinatura não encontrado.");
    const sit = situacao(r.d);
    if (sit === "assinado") throw new Error("Este documento já foi assinado.");
    if (sit === "cancelado") throw new Error("Este link foi cancelado. Peça um novo ao RH.");
    if (sit === "expirado") throw new Error("Este link venceu. Peça um novo ao RH.");
    if (!cpfConfere(r.c.cpf, data.documento)) throw new Error("O CPF digitado não confere com o cadastro.");
    const conteudo = conteudoAssinadoRh({ nome: r.c.nome, cpf: r.c.cpf, tipo: r.d.tipo as TipoDoc, competencia: r.d.competencia, sha256: r.d.sha256 }, data.nome);
    const hash = await sha256Hex(`${conteudo}|${data.assinatura}`);
    const { getRequestIP, getRequestHeader } = await import("@tanstack/react-start/server");
    const agora = new Date().toISOString();
    const { data: upd, error } = await r.db.from("rh_envio_documentos").update({
      assinado_em: agora, assinado_nome: data.nome, assinado_documento: (data.documento ?? "").replace(/\D/g, "") || null, assinatura_png: data.assinatura, conteudo_hash: hash,
      ip: getRequestIP({ xForwardedFor: true }) ?? null, user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
    }).eq("id", r.d.id).is("assinado_em", null).is("revogado_em", null).gt("expira_em", agora).select("id");
    if (error) { console.error("assinarDocumentoRh", error); throw new Error("Não foi possível registrar a assinatura. Tente de novo."); }
    if (!upd?.length) throw new Error("Este link não está mais disponível para assinatura.");
    return { ok: true, assinado_em: agora, conteudo_hash: hash };
  });
