import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário: importa abastecimentos e manutenções do monday.com (somente leitura no monday). */
export const Route = createFileRoute("/api/public/jobs/monday-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sincronizarMonday, LOCK_MONDAY } = await import("@/lib/monday-sync.server");
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        const { registrarFalhaRobo } = await import("@/lib/robo-execucao.server");
        try {
          const job = sincronizarMonday(supabaseAdmin).then(async (r) => { try { const { importarCuponsMonday } = await import("@/lib/monday-anexos.server"); await importarCuponsMonday(supabaseAdmin); } catch (e) { console.error("anexos monday", e); } return r; });
          if (emSegundoPlano(job.catch((e) => registrarFalhaRobo(supabaseAdmin, LOCK_MONDAY, e)))) return Response.json({ ok: true, iniciado: true }, { status: 202 });
          const r = await job;
          return Response.json({ ok: r.status !== "erro", ...r }, { status: r.status === "erro" ? 502 : 200 });
        } catch (e) {
          console.error("monday-sync failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
