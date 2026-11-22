import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** recalcular_referencias: rotina diária que recalcula as referências de preço por litro e grava o histórico do dia. */
export const Route = createFileRoute("/api/public/jobs/recalcular-referencias")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { recalcularReferencias } = await import("@/lib/revisao-preco/referencia-dados.server");
        try {
          return Response.json({ ok: true, ...(await recalcularReferencias(supabaseAdmin)) });
        } catch (e) {
          console.error("recalcular-referencias failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
