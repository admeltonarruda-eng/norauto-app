// Justificativa de ponto: colaborador assina no portal → gestor da filial assina/aprova ou devolve → RH valida ou recusa.
// Cada etapa confere quem chama com a sessão do usuário antes de gravar; o trigger tg_rh_just_guarda impede pular etapas.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { conteudoJustificativa, validarJustificativa } from "./justificativa";

const PNG = z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300000);
const seg = z.object({ inicio: z.string(), fim: z.string() });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const hojeSp = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
async function ip() { const { getRequestIP } = await import("@tanstack/react-start/server"); return getRequestIP({ xForwardedFor: true }) ?? null; }
async function nomeUsuario(db: { from: (t: "profiles") => any }, id: string) { const { data } = await db.from("profiles").select("full_name,email").eq("id", id).maybeSingle(); return (data?.full_name || data?.email || "Usuário") as string; }

export const enviarJustificativa = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), tipo: z.enum(["marcacao_errada", "esquecimento", "falta", "atestado", "servico_externo"]), horarios: z.array(seg).max(4), motivo: z.string().max(2000), assinatura: PNG, aceite: z.literal(true) }).parse(x))
  .handler(async ({ data, context }) => {
    const v = await context.supabase.from("rh_ponto_vinculos").select("colaborador_id").eq("usuario_id", context.userId).maybeSingle();
    if (!v.data) throw new Error("Sua conta não está vinculada ao cadastro.");
    const erros = validarJustificativa(data, hojeSp());
    if (erros.length) throw new Error(erros[0]);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const c = await db.from("sgg_colaboradores").select("id,nome,filial_id").eq("id", v.data.colaborador_id).single();
    if (c.error) throw new Error("Cadastro não encontrado.");
    const aberta = await db.from("rh_ponto_justificativas").select("id").eq("colaborador_id", c.data.id).eq("data", data.data).in("status", ["aguardando_gestor", "aguardando_rh"]).limit(1);
    if (aberta.data?.length) throw new Error("Já existe uma justificativa em andamento para este dia.");
    const texto = conteudoJustificativa({ colaborador_id: c.data.id, nome: c.data.nome, ...data });
    const hash = await sha(`${texto}|${data.assinatura}`);
    const r = await db.from("rh_ponto_justificativas").insert({ colaborador_id: c.data.id, filial_id: c.data.filial_id, usuario_id: context.userId, data: data.data, tipo: data.tipo, horarios: data.horarios, motivo: data.motivo.trim(), conteudo_hash: hash, colab_nome: c.data.nome, colab_assinatura: data.assinatura, colab_ip: await ip() }).select("id").single();
    if (r.error) throw new Error("Não foi possível enviar agora.");
    await db.from("rh_ponto_justificativa_historico").insert({ justificativa_id: r.data.id, etapa: "colaborador_assinou", usuario_id: context.userId, nome: c.data.nome });
    return { ok: true };
  });

export const decidirJustificativa = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id: z.string().uuid(), etapa: z.enum(["gestor", "rh"]), aprovar: z.boolean(), motivo: z.string().max(2000).default(""), assinatura: PNG.optional() }).parse(x))
  .handler(async ({ data, context }) => {
    const s = context.supabase;
    const j = await s.from("rh_ponto_justificativas").select("id,status,filial_id,usuario_id").eq("id", data.id).maybeSingle();
    if (!j.data) throw new Error("Justificativa não encontrada.");
    if (j.data.usuario_id === context.userId) throw new Error("Você não pode aprovar a sua própria justificativa.");
    if (!data.aprovar && data.motivo.trim().length < 5) throw new Error("Informe o motivo.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const nome = await nomeUsuario(s as never, context.userId), agora = new Date().toISOString();
    if (data.etapa === "gestor") {
      if (j.data.status !== "aguardando_gestor") throw new Error("Esta justificativa não está com o gestor.");
      const [g, gg, ad, fv] = await Promise.all([
        s.rpc("has_role", { _user_id: context.userId, _role: "gestor" }), s.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
        s.rpc("has_role", { _user_id: context.userId, _role: "admin" }), j.data.filial_id ? s.rpc("filial_visivel", { _u: context.userId, _filial: j.data.filial_id }) : Promise.resolve({ data: false }),
      ]);
      if (!(g.data || gg.data || ad.data) || !fv.data) throw new Error("Só o gestor da filial do colaborador pode assinar.");
      if (data.aprovar && !data.assinatura) throw new Error("Assine para aprovar.");
      const u = await db.from("rh_ponto_justificativas").update({ status: data.aprovar ? "aguardando_rh" : "devolvida", gestor_id: context.userId, gestor_nome: nome, gestor_assinatura: data.aprovar ? data.assinatura : null, gestor_assinado_em: agora, gestor_motivo: data.motivo.trim() || null }).eq("id", data.id).eq("status", "aguardando_gestor").select("id");
      if (u.error || !u.data?.length) throw new Error("Não foi possível registrar.");
    } else {
      if (j.data.status !== "aguardando_rh") throw new Error("Esta justificativa não está com o RH.");
      const p = await s.rpc("tem_permissao", { _uid: context.userId, _modulo: "folha", _acao: "aprovar" });
      if (!p.data) throw new Error("Só o RH pode validar.");
      const u = await db.from("rh_ponto_justificativas").update({ status: data.aprovar ? "validada" : "recusada", rh_id: context.userId, rh_nome: nome, rh_em: agora, rh_motivo: data.motivo.trim() || null }).eq("id", data.id).eq("status", "aguardando_rh").select("id");
      if (u.error || !u.data?.length) throw new Error("Não foi possível registrar.");
    }
    await db.from("rh_ponto_justificativa_historico").insert({ justificativa_id: data.id, etapa: `${data.etapa}_${data.aprovar ? "aprovou" : data.etapa === "gestor" ? "devolveu" : "recusou"}`, usuario_id: context.userId, nome, motivo: data.motivo.trim() || null });
    return { ok: true };
  });
