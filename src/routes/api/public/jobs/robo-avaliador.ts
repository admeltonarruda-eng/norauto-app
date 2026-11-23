import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô Avaliador diário: saúde das telas + verificações de integridade (só leitura nas tabelas de negócio) + cruzamento. */
export const Route = createFileRoute("/api/public/jobs/robo-avaliador")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { registrarRodadaRobo } = await import("@/lib/robo-execucao.server");
        // O agendador desiste em ~5 s: responde já e roda em segundo plano (antes a rodada era cancelada e nunca registrava).
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        const rodar = async () => {
        const t0 = Date.now();
        try {
        const ontem = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
        await db.rpc("robo_calcular_saude", { _dia: ontem });
        await db.rpc("robo_calcular_saude", {});
        const { data: regras } = await db.from("robo_integrity_rules").select("id").eq("ativa", true).order("ultima_execucao", { ascending: true, nullsFirst: true });
        const ids = (regras ?? []).map((r) => r.id);
        let falhas = 0, feitas = 0;
        // O servidor corta o segundo plano ~30 s após a resposta: roda as regras mais antigas primeiro e para a tempo
        // de registrar a rodada; as restantes ficam para a próxima execução.
        for (let i = 0; i < ids.length && Date.now() - t0 < 15_000; i += 8) {
          const res = await Promise.all(ids.slice(i, i + 8).map((id) => db.rpc("robo_executar_regra", { _id: id })));
          feitas += res.length;
          falhas += res.filter((r) => r.error || (r.data as { ok?: boolean } | null)?.ok === false).length;
        }
        if (Date.now() - t0 < 20_000) await db.rpc("robo_cruzar_telemetria");
        // Registra os alertas de saúde efetivamente enviados ao sino dos administradores (um por funcionalidade/dia/motivo).
        const { alertasSaude } = await import("@/lib/robo/saude");
        const desde = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10);
        const [{ data: hist }, { count: admins }] = await Promise.all([
          db.from("robo_feature_health_daily").select("feature_id,dia,health_score").gte("dia", desde).limit(10000),
          db.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "admin"),
        ]);
        const novos = alertasSaude((hist ?? []) as never).filter((a) => a.dia >= ontem)
          .map((a) => ({ feature_id: a.feature_id, dia: a.dia, motivo: a.motivo, score: a.score, media: a.media, canal: "sino", destinatarios: admins ?? 0 }));
        if (novos.length) await db.from("robo_saude_alertas_enviados").upsert(novos, { onConflict: "feature_id,dia,motivo,canal", ignoreDuplicates: true });
        await registrarRodadaRobo(db, "robo-avaliador", falhas ? "parcial" : "ok", falhas ? `${falhas} regra(s) de integridade falharam` : null, { regras: ids.length, executadas: feitas, falhas, alertas: novos.length });
        return Response.json({ ok: true, regras: ids.length, falhas, alertas: novos.length });
        } catch (e) {
          console.error("robo-avaliador failed", e);
          await registrarRodadaRobo(db, "robo-avaliador", "erro", e instanceof Error ? e.message : String(e), null);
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
