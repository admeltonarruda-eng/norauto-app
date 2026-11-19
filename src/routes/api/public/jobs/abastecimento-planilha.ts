import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô: importa a aba BASE_ABASTECIMENTO da planilha do SharePoint (somente leitura) para a base de abastecimentos. */
export const Route = createFileRoute("/api/public/jobs/abastecimento-planilha")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sincronizarPlanilhaAbastecimento } = await import("@/lib/abastecimento-sharepoint.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        try {
          // O agendador desiste em ~5 s e a leitura da planilha leva mais: responde já e termina em segundo plano.
          const job = sincronizarPlanilhaAbastecimento(supabaseAdmin, "automatico", null);
          const { registrarFalhaRobo } = await import("@/lib/robo-execucao.server");
          if (emSegundoPlano(job.catch((e) => registrarFalhaRobo(supabaseAdmin, "abastecimento_planilha_sharepoint", e)))) return Response.json({ ok: true, iniciado: true }, { status: 202 });
          const r = await job;
          return Response.json({ ok: r.status !== "erro", ...r }, { status: r.status === "erro" ? 502 : 200 });
        } catch (e) {
          console.error("abastecimento-planilha failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
