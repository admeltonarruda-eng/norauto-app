import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário: gera rascunhos de medição e envia fechamentos aprovados por e-mail. */
export const Route = createFileRoute("/api/public/jobs/medicoes-automaticas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runMeasurementAutomation } = await import("@/lib/auto-measurement.server");
        try {
          const r = await runMeasurementAutomation(supabaseAdmin);
          return Response.json({ ok: r.falhas.length === 0, executado: r.executado, geradas: r.geradas, preenchidas: r.preenchidas, enviadas: r.enviadas, retidas: r.retidas, falhas: r.falhas.length, detalhes: r.falhas.slice(0, 10) }, { status: r.falhas.length ? 207 : 200 });
        } catch (e) {
          console.error("medicoes-automaticas failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
