import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/powerfleet-monitor")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { monitorarPowerFleet } = await import("@/lib/powerfleet-monitor.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        const job = monitorarPowerFleet(supabaseAdmin);
        if (emSegundoPlano(job)) return Response.json({ iniciado: true }, { status: 202 });
        try { return Response.json(await job); }
        catch { return Response.json({ erro: "Falha interna no monitor Power Fleet." }, { status: 500 }); }
      },
    },
  },
});