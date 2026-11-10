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
        try {
          const r = await sincronizarPlanilhaAbastecimento(supabaseAdmin, "automatico", null);
          return Response.json({ ok: r.status !== "erro", ...r }, { status: r.status === "erro" ? 502 : 200 });
        } catch (e) {
          console.error("abastecimento-planilha failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
