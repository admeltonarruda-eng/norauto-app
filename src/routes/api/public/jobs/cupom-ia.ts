import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô de hora em hora: lê pela IA até 12 cupons (3 por vez, parando antes do corte de ~30 s) ainda não lidos e abre alerta quando não batem com o lançamento. */
export const Route = createFileRoute("/api/public/jobs/cupom-ia")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { lerCuponsPendentes } = await import("@/lib/cupom-robo.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        try {
          // O agendador desiste em ~5 s: responde já e lê os cupons em segundo plano.
          const job = lerCuponsPendentes(supabaseAdmin);
          if (emSegundoPlano(job)) return Response.json({ ok: true, iniciado: true }, { status: 202 });
          return Response.json(await job);
        }
        catch (e) { console.error("cupom-ia", e); return Response.json({ ok: false }, { status: 500 }); }
      },
    },
  },
});
