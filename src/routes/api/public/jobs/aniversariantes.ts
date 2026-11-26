import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/aniversariantes")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { rodarLembretes } = await import("@/lib/aniversariantes/lembretes.server");
        try { return Response.json(await rodarLembretes(supabaseAdmin)); }
        catch { return Response.json({ erro: "Falha nos lembretes de aniversário." }, { status: 500 }); }
      },
    },
  },
});
