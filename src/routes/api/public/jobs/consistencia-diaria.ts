import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário: cruza os módulos e atualiza as pendências (nunca altera valores). */
export const Route = createFileRoute("/api/public/jobs/consistencia-diaria")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        await db.from("automation_locks").upsert({ name: "consistencia-diaria", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true });
        const { data, error } = await db.rpc("consistencia_atualizar");
        if (error) {
          await finalizarRobo(db, "consistencia-diaria", "erro", error.message, null);
          return Response.json({ ok: false }, { status: 500 });
        }
        await finalizarRobo(db, "consistencia-diaria", "ok", null, data);
        return Response.json({ ok: true, abertas: data });
      },
    },
  },
});
