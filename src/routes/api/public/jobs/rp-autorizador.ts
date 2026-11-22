import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Autorizador automático da Revisão de Preço: avalia lançamentos novos e recalibra os pontos com as decisões humanas. */
export const Route = createFileRoute("/api/public/jobs/rp-autorizador")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { autorizarPendentes, calibrarAutomatico } = await import("@/lib/revisao-preco/fila-dados.server");
        try {
          const autorizacao = await autorizarPendentes(supabaseAdmin, 60);
          const calibracao = await calibrarAutomatico(supabaseAdmin);
          return Response.json({ ok: true, autorizacao, calibracao: { ajustes: calibracao.ajustes.length } });
        } catch (e) { console.error("rp-autorizador failed", e); return Response.json({ ok: false }, { status: 500 }); }
      },
    },
  },
});
