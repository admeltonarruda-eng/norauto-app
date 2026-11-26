// Job server-side dos lembretes de aniversário. Idempotência pela constraint UNIQUE do banco.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { alvosDoDia, canaisDe, chaveIdempotencia, hojeNoFuso, horaNoFuso, type ColabEntrada } from "./regras";

type Db = SupabaseClient<Database>;

async function colaboradores(db: Db): Promise<ColabEntrada[]> {
  const out: ColabEntrada[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db.from("sgg_colaboradores").select("id, nome, ativo, data_nascimento").eq("ativo", true).order("id").range(de, de + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

async function enviarEmail(destinos: string[], nome: string, dia: string, chave: string) {
  const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
  for (const to of destinos) {
    let ultimo: unknown;
    for (let t = 0; t < 3; t++) {
      try { await sendTemplateEmail("aniversario-lembrete", to, { templateData: { nome, dia }, idempotencyKey: `${chave}:${to}` }); ultimo = null; break; }
      catch (e) { ultimo = e; await new Promise((r) => setTimeout(r, 500 * 2 ** t)); }
    }
    if (ultimo) throw ultimo;
  }
}

export async function entregar(db: Db, linha: { id: string; canal: string; colaborador_nome: string | null; dia_aniversario: string | null; chave_idempotencia: string }, destinos: string[]) {
  try {
    if (linha.canal === "email") {
      if (!destinos.length) throw new Error("Nenhum e-mail destinatário configurado");
      await enviarEmail(destinos, linha.colaborador_nome ?? "", linha.dia_aniversario ?? "", linha.chave_idempotencia);
    }
    await db.from("log_lembretes_aniversario").update({ status: "enviado", data_envio: new Date().toISOString(), mensagem_erro: null }).eq("id", linha.id);
    return true;
  } catch (e) {
    await db.from("log_lembretes_aniversario").update({ status: "falha", data_envio: new Date().toISOString(), mensagem_erro: String((e as Error)?.message ?? e).slice(0, 500) }).eq("id", linha.id);
    return false;
  }
}

export const emailsDe = (d: unknown): string[] => (Array.isArray(d) ? d.filter((x): x is string => typeof x === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) : []);

export async function rodarLembretes(db: Db, agora = new Date()) {
  const { data: cfg } = await db.from("config_lembretes_aniversario").select("*").order("criado_em").limit(1).maybeSingle();
  if (!cfg || !cfg.ativo) return { ativo: false, enviados: 0, falhas: 0 };
  const tz = cfg.timezone || "America/Sao_Paulo";
  if (horaNoFuso(tz, agora) < String(cfg.hora_envio).slice(0, 5)) return { ativo: true, aguardandoHora: true, enviados: 0, falhas: 0 };
  const hoje = hojeNoFuso(tz, agora);
  const alvos = alvosDoDia(await colaboradores(db), hoje, cfg.dias_antecedencia);
  const destinos = emailsDe(cfg.destinatarios);
  let enviados = 0, falhas = 0;
  for (const a of alvos) for (const canal of canaisDe(cfg.canal)) {
    const chave = chaveIdempotencia(a.id, a.ano_referencia, a.tipo, canal);
    const { data: linha, error } = await db.from("log_lembretes_aniversario")
      .insert({ colaborador_id: a.id, colaborador_nome: a.nome, dia_aniversario: a.dia, ano_referencia: a.ano_referencia, tipo: a.tipo, canal, chave_idempotencia: chave, status: "ignorado" })
      .select("id, canal, colaborador_nome, dia_aniversario, chave_idempotencia").single();
    if (error || !linha) continue; // já registrado (constraint única) — pula
    (await entregar(db, linha, destinos)) ? enviados++ : falhas++;
  }
  return { ativo: true, enviados, falhas };
}
