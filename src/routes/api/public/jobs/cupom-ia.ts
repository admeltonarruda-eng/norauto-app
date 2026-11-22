import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô de hora em hora: lê pela IA até 12 cupons ainda não lidos e abre alerta quando não batem com o lançamento. */
export const Route = createFileRoute("/api/public/jobs/cupom-ia")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { lerCuponsPendentes } = await import("@/lib/cupom-robo.server");
        try { return Response.json(await lerCuponsPendentes(supabaseAdmin)); }
        catch (e) { console.error("cupom-ia", e); return Response.json({ ok: false }, { status: 500 }); }
      },
    },
  },
});
