import { createFileRoute } from "@tanstack/react-router";
import { confere, statusRodada } from "@/lib/saude-robos";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô Avaliador diário: saúde das telas + verificações de integridade (só leitura nas tabelas de negócio) + cruzamento. */
export const Route = createFileRoute("/api/public/jobs/robo-avaliador")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        // O agendador desiste em ~5 s: responde já e roda em segundo plano (antes a rodada era cancelada e nunca registrava).
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        const rodar = async () => {
        const t0 = Date.now();
        const erros: string[] = [];
        try {
          confere(await db.from("automation_locks").upsert({ name: "robo-avaliador", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar rodada");
        const ontem = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
        confere(await db.rpc("robo_calcular_saude", { _dia: ontem }), "Calcular saúde anterior");
        confere(await db.rpc("robo_calcular_saude", {}), "Calcular saúde atual");
        const { data: regras } = confere(await db.from("robo_integrity_rules").select("id").eq("ativa", true).order("ultima_execucao", { ascending: true, nullsFirst: true }), "Ler regras ativas");
        const ids = (regras ?? []).map((r) => r.id);
        let falhas = 0, feitas = 0;
        // O servidor corta o segundo plano ~30 s após a resposta: roda as regras mais antigas primeiro e para a tempo
        // de registrar a rodada; as restantes ficam para a próxima execução.
        for (let i = 0; i < ids.length && Date.now() - t0 < 15_000; i += 8) {
          const res = await Promise.all(ids.slice(i, i + 8).map(async (id) => { try { return await db.rpc("robo_executar_regra", { _id: id }); } catch (e) { return { data: null, error: { message: String(e) } }; } }));
          feitas += res.length;
          falhas += res.filter((r) => r.error || (r.data as { ok?: boolean } | null)?.ok === false).length;
        }
        if (falhas) erros.push(`${falhas} regra(s) de integridade falharam`);
        if (feitas < ids.length) erros.push(`${ids.length - feitas} regra(s) não executadas por orçamento de tempo`);
        if (Date.now() - t0 < 20_000) {
          try { confere(await db.rpc("robo_cruzar_telemetria"), "Cruzar telemetria"); }
          catch (e) { erros.push(`Cruzar telemetria: ${String(e)}`); }
        } else erros.push("Cruzamento não executado por orçamento de tempo");
        // Registra os alertas de saúde efetivamente enviados ao sino dos administradores (um por funcionalidade/dia/motivo).
        const { alertasSaude } = await import("@/lib/robo/saude");
        const desde = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10);
        const leituras = await Promise.all([
          db.from("robo_feature_health_daily").select("feature_id,dia,health_score").gte("dia", desde).limit(10000),
          db.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "admin"),
        ]);
        const { data: hist } = confere(leituras[0], "Ler historico de saude");
        const { count: admins } = confere(leituras[1], "Ler administradores");
        const novos = alertasSaude((hist ?? []) as never).filter((a) => a.dia >= ontem)
          .map((a) => ({ feature_id: a.feature_id, dia: a.dia, motivo: a.motivo, score: a.score, media: a.media, canal: "sino", destinatarios: admins ?? 0 }));
        if (novos.length) try { confere(await db.from("robo_saude_alertas_enviados").upsert(novos, { onConflict: "feature_id,dia,motivo,canal", ignoreDuplicates: true }), "Registrar alertas"); } catch (e) { erros.push(`Registrar alertas: ${String(e)}`); }
        await finalizarRobo(db, "robo-avaliador", statusRodada(null, erros), erros.join("; ") || null, { regras: ids.length, executadas: feitas, falhas, pendentes: ids.length - feitas, erros, alertas: novos.length });
        return Response.json({ ok: erros.length === 0, regras: ids.length, executadas: feitas, falhas, pendentes: ids.length - feitas, erros, alertas: novos.length }, { status: erros.length ? 207 : 200 });
        } catch (e) {
          console.error("robo-avaliador failed", e);
          try { await finalizarRobo(db, "robo-avaliador", "erro", e instanceof Error ? e.message : String(e), null); } catch (persistencia) { console.error("Falha ao persistir erro da rodada", persistencia, "Erro original", e); }
          return Response.json({ ok: false }, { status: 500 });
        }
        };
        const job = rodar();
        if (emSegundoPlano(job)) return Response.json({ ok: true, iniciado: true }, { status: 202 });
        return job;
      },
    },
  },
});
