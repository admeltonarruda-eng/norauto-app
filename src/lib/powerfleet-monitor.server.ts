import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { executarDiagnosticoPowerFleet } from "./powerfleet-diagnostico.server";
import { buscarTodas, buscarTodasEmLotes } from "./buscar-todas";
import { confere } from "./saude-robos";
import { URL_PUBLICA } from "./url-publica";
import { POWERFLEET_MONITOR, POWERFLEET_INTERVALO_MIN, POWERFLEET_TIMEOUT_MS, POWERFLEET_DEADLINE_MS, chaveAlertaPowerFleet, esperaPowerFleet } from "./powerfleet-monitor";

/** Only checks connectivity and records robot health; never imports or changes fleet events. */
export async function monitorarPowerFleet(db: SupabaseClient<Database>) {
  const agora = new Date();
  confere(await db.from("automation_locks").upsert({ name: POWERFLEET_MONITOR, locked_until: agora.toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar monitor Power Fleet");
  const trava = confere(await db.from("automation_locks")
    .update({ locked_until: new Date(agora.getTime() + 120_000).toISOString() })
    .eq("name", POWERFLEET_MONITOR).lte("locked_until", agora.toISOString())
    .or(`last_run_at.is.null,last_run_at.lt.${new Date(agora.getTime() - 25 * 60_000).toISOString()}`)
    .select("name"), "Reservar monitor Power Fleet");
  if (!trava.data?.length) return { ignorado: true };
  try {
    // A global deadline keeps the diagnostic below the short background window.
    const deadline = AbortSignal.timeout(POWERFLEET_DEADLINE_MS);
    const requisitar: typeof fetch = (input, init) => fetch(input, {
      ...init, signal: AbortSignal.any([deadline, ...(init?.signal ? [init.signal] : [])]),
    });
    const resultado = await executarDiagnosticoPowerFleet(process.env, requisitar, POWERFLEET_TIMEOUT_MS);
    const falha = resultado.etapas.find((e) => !e.ok);
    let enviados = 0;
    let suprimidos = 0;
    let errosEnvio = 0;
    const falhasEnvio: string[] = [];
    if (falha) {
      const papeis = await buscarTodas<{ user_id: string }>((de, ate) => db.from("user_roles").select("user_id").in("role", ["admin", "ti", "gerente_geral"]).order("user_id").range(de, ate));
      const ids = [...new Set(papeis.map((p) => p.user_id))];
      const perfis = await buscarTodasEmLotes<{ email: string | null }>(ids, 100, (lote, de, ate) => db.from("profiles").select("email").in("id", lote).order("id").range(de, ate));
      const emails = [...new Set(perfis.map((p) => p.email).filter((e): e is string => !!e))];
      const { sendTemplateEmail } = await import("./email-templates/send-email");
      const dia = agora.toISOString().slice(0, 10);
      const motivo = `${falha.etapa}: ${falha.detalhe} Verificado em ${agora.toLocaleString("pt-BR", { timeZone: "America/Belem" })}. Etapas posteriores não foram verificadas.`;
      // Bounded batches; failed sends retry on the next scheduled check with the same key.
      for (let i = 0; i < emails.length; i += 6) {
        await Promise.all(emails.slice(i, i + 6).map(async (to) => {
          try {
            const envio = await sendTemplateEmail("robo-alerta", to, {
              templateData: { robo: `Power Fleet — ${falha.etapa}`, motivo, link: `${URL_PUBLICA}/operacoes/telemetria` },
              idempotencyKey: chaveAlertaPowerFleet(falha.etapa, dia, to),
            });
            if (envio.sent) enviados++; else suprimidos++;
          } catch (e) {
            errosEnvio++;
            const codigo = e && typeof e === "object" && "code" in e ? e.code : null;
            falhasEnvio.push(codigo === "no_matching_sender" ? "Remetente de e-mail não configurado neste espaço" : "Serviço de e-mail recusou o envio");
          }
        }));
      }
      if (!emails.length) { errosEnvio++; falhasEnvio.push("Nenhum responsável com e-mail cadastrado"); }
    }
    const fim = new Date();
    // A 429 may be the hourly quota; wait over an hour instead of retrying.
    const espera = esperaPowerFleet(falha?.status);
    const erro = [falha ? `${falha.etapa}: ${falha.detalhe}` : null, errosEnvio ? `${errosEnvio} falha(s) no envio de alertas: ${[...new Set(falhasEnvio)].join("; ")}` : null].filter(Boolean).join("; ");
    confere(await db.from("automation_locks").update({
      last_run_at: fim.toISOString(), last_status: falha || errosEnvio ? "erro" : "ok",
      last_error: erro || null, intervalo_min: POWERFLEET_INTERVALO_MIN,
      locked_until: new Date(fim.getTime() + espera).toISOString(),
      last_result: { ...resultado, enviados, suprimidos, errosEnvio, falhasEnvio, verificado_em: fim.toISOString() },
      ...(!falha ? { last_ok_at: fim.toISOString() } : {}),
    }).eq("name", POWERFLEET_MONITOR), "Registrar diagnóstico Power Fleet");
    return { ...resultado, enviados, suprimidos, errosEnvio, falhasEnvio };
  } catch {
    confere(await db.from("automation_locks").update({
      last_run_at: new Date().toISOString(), last_status: "erro",
      last_error: "Falha interna ao executar ou registrar monitoramento Power Fleet.",
      locked_until: new Date().toISOString(), intervalo_min: POWERFLEET_INTERVALO_MIN,
    }).eq("name", POWERFLEET_MONITOR), "Registrar falha do monitor Power Fleet");
    throw new Error("Falha interna no monitor Power Fleet.");
  }
}