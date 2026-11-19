import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô: relê as planilhas de fluxo de caixa (NRT e LOG) no SharePoint, somente leitura, e espelha a aba diária. */
export const Route = createFileRoute("/api/public/jobs/fluxo-caixa-planilha")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sincronizarFluxoCaixa } = await import("@/lib/fluxo-caixa-sharepoint.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        try {
          const job = sincronizarFluxoCaixa(supabaseAdmin, "automatico", null);
          const { registrarFalhaRobo } = await import("@/lib/robo-execucao.server");
          if (emSegundoPlano(job.catch((e) => registrarFalhaRobo(supabaseAdmin, "fluxo_caixa_sharepoint", e)))) return Response.json({ ok: true, iniciado: true }, { status: 202 });
          const r = await job;
          return Response.json({ ok: r.every((x) => x.status !== "erro"), r }, { status: r.some((x) => x.status === "erro") ? 502 : 200 });
        } catch (e) {
          console.error("fluxo-caixa-planilha failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
