import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô vigia (de hora em hora): encerra execuções presas em "rodando" e registra quais robôs estão atrasados ou com erro. */
export const Route = createFileRoute("/api/public/jobs/vigia-robos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { ROBOS, avaliarRobo, precisaAtencao, alertasFilaCupons } = await import("@/lib/saude-robos");
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        try {
          const limite = new Date(Date.now() - 15 * 60e3).toISOString();
          const fim = { status: "erro", erro: "Interrompida antes de terminar (encerrada pelo vigia).", concluido_em: new Date().toISOString() };
          const [a, f] = await Promise.all([
            db.from("abastecimento_sync_execucoes").update(fim).eq("status", "rodando").lt("iniciado_em", limite).select("id"),
            db.from("fin_sync_execucoes").update(fim).eq("status", "rodando").lt("iniciado_em", limite).select("id"),
          ]);
          const { data: locks, error } = await db.from("automation_locks").select("name,locked_until,last_run_at,last_status,last_error,last_ok_at");
          if (error) throw new Error(error.message);
          const saude = ROBOS.filter((r) => r.nome !== "vigia-robos").map((r) => avaliarRobo(r, locks?.find((l) => l.name === r.nome)));
          const atencao = saude.filter(precisaAtencao).map((s) => ({ robo: s.robo.titulo, status: s.status, motivo: s.motivo }));
          // Fila de cupons: sem progresso ou com falhas acumuladas
          const [{ count: comFoto }, { data: leit }] = await Promise.all([
            db.from("frota_abastecimentos").select("id", { count: "exact", head: true }).not("foto_cupom", "is", null),
            db.from("abastecimento_cupom_leituras").select("status,lido_em").limit(10000),
          ]);
          const dia = Date.now() - 864e5;
          const ultimaLeitura = (leit ?? []).reduce<string | null>((m, l) => (!m || l.lido_em > m ? l.lido_em : m), null);
          const erros = (leit ?? []).filter((l) => l.status === "erro");
          const lockCupom = locks?.find((l) => l.name === "cupom-ia");
          for (const al of alertasFilaCupons({ naFila: Math.max(0, (comFoto ?? 0) - (leit?.length ?? 0)), ultimaLeitura, erros: erros.length, erros24h: erros.filter((l) => Date.parse(l.lido_em) > dia).length, ultimaExecucao: lockCupom?.last_run_at ?? null })) {
            atencao.push({ robo: "Fila de cupons", status: al.tipo === "erros" ? "erro" : "atrasado", motivo: al.motivo });
          }
          const resultado = { presas_encerradas: (a.data?.length ?? 0) + (f.data?.length ?? 0), atencao };
          await db.from("automation_locks").upsert({ name: "vigia-robos", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true });
          await finalizarRobo(db, "vigia-robos", "ok", null, resultado);
          return Response.json({ ok: true, ...resultado });
        } catch (e) {
          await finalizarRobo(db, "vigia-robos", "erro", e instanceof Error ? e.message : String(e), null);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
