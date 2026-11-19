import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô próprio (de hora em hora, separado da leitura da planilha): correção automática de placas e revisão automática de preços. */
export const Route = createFileRoute("/api/public/jobs/abastecimento-manutencao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { manutencaoAbastecimento } = await import("@/lib/abastecimento-sharepoint.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        const { registrarFalhaRobo } = await import("@/lib/robo-execucao.server");
        try {
          const job = manutencaoAbastecimento(supabaseAdmin, null);
          if (emSegundoPlano(job.catch((e) => registrarFalhaRobo(supabaseAdmin, "abastecimento_manutencao", e)))) return Response.json({ ok: true, iniciado: true }, { status: 202 });
          const r = await job;
          return Response.json({ ok: r.status !== "erro", ...r }, { status: r.status === "erro" ? 502 : 200 });
        } catch (e) {
          console.error("abastecimento-manutencao failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
