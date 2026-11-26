import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário Blue Fleet: só leitura na API; espelha financeiro, frota e solicitações. */
export const Route = createFileRoute("/api/public/jobs/bluefleet-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sincronizarBlueFleet } = await import("@/lib/bluefleet-sync.server");
        const manual = new URL(request.url).hostname === "interno";
        try { return Response.json(await sincronizarBlueFleet(supabaseAdmin, manual)); }
        catch { return Response.json({ erro: "Falha no robô Blue Fleet." }, { status: 500 }); }
      },
    },
  },
});
