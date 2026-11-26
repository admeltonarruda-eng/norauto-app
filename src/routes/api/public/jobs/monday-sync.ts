import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { conferirEtapaCupons } from "@/lib/monday-cupons-resultado";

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
          // Leitura incremental: só o que mudou desde 2 dias antes do último sucesso (cabe no limite de ~30 s). A leitura completa fica para o botão manual.
          const { data: lk } = await supabaseAdmin.from("automation_locks").select("last_ok_at").eq("name", LOCK_MONDAY).maybeSingle();
          const base = lk?.last_ok_at ? Date.parse(lk.last_ok_at) : Date.now() - 30 * 864e5;
          const desde = new Date(base - 2 * 864e5).toISOString();
          const job = sincronizarMonday(supabaseAdmin, desde).then((r) => conferirEtapaCupons(r,
            async () => {
              const { importarCuponsMonday } = await import("@/lib/monday-anexos.server");
              return importarCuponsMonday(supabaseAdmin);
            },
            async (resultado) => {
              const { error } = await supabaseAdmin.from("automation_locks").update({
                last_status: resultado.status, last_error: resultado.erro ?? null, last_result: resultado as never,
              }).eq("name", LOCK_MONDAY);
              if (error) throw new Error("Não foi possível registrar o resultado da etapa de cupons Monday.");
            },
          ));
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
