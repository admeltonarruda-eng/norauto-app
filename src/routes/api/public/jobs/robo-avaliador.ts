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
        const ontem = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
        await db.rpc("robo_calcular_saude", { _dia: ontem });
        await db.rpc("robo_calcular_saude", {});
        const { data: regras } = await db.from("robo_integrity_rules").select("id").eq("ativa", true);
        const ids = (regras ?? []).map((r) => r.id);
        let falhas = 0;
        for (let i = 0; i < ids.length; i += 8) {
          const res = await Promise.all(ids.slice(i, i + 8).map((id) => db.rpc("robo_executar_regra", { _id: id })));
          falhas += res.filter((r) => r.error || (r.data as { ok?: boolean } | null)?.ok === false).length;
        }
        await db.rpc("robo_cruzar_telemetria");
        return Response.json({ ok: true, regras: ids.length, falhas });
      },
    },
  },
});
