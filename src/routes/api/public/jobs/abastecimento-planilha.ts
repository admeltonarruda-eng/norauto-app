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
          const corpo = (await request.json().catch(() => ({}))) as { modo?: string };
          if (corpo.modo === "retentativa") {
            // Nova tentativa automática: só age se a última rodada automática falhou ou ultrapassou o limite.
            const { decidirRetentativa } = await import("@/lib/planilha-retentativa");
            const { data: execs } = await supabaseAdmin.from("abastecimento_sync_execucoes").select("id,status,gatilho,iniciado_em,concluido_em,erro").eq("gatilho", "automatico").order("iniciado_em", { ascending: false }).limit(10);
            const d = decidirRetentativa(execs ?? [], Date.now());
            if (d.alertar && d.execucaoId) {
              if (d.situacao === "estourou") {
                await supabaseAdmin.from("abastecimento_sync_execucoes").update({ status: "erro", erro: "Ultrapassou o limite de execução (cortada).", concluido_em: new Date().toISOString() }).eq("id", d.execucaoId).eq("status", "rodando");
                await supabaseAdmin.from("automation_locks").update({ locked_until: new Date().toISOString() }).eq("name", "abastecimento_planilha_sharepoint");
              }
              const { data: papeis } = await supabaseAdmin.from("user_roles").select("user_id").in("role", ["admin", "ti", "gerente_geral"]);
              const ids = [...new Set((papeis ?? []).map((x) => x.user_id))];
              const { data: perfis } = ids.length ? await supabaseAdmin.from("profiles").select("email").in("id", ids) : { data: [] };
              const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
              const { URL_PUBLICA } = await import("@/lib/url-publica");
              const motivo = `${d.motivo}. ${d.tentar ? `Nova tentativa automática em andamento (${d.falhasSeguidas}ª falha seguida).` : `Foram ${d.falhasSeguidas} falhas seguidas: as novas tentativas pararam até a próxima rodada normal ou "Forçar agora".`}`;
              for (const to of new Set((perfis ?? []).map((x) => x.email).filter((e): e is string => !!e))) {
                try { await sendTemplateEmail("robo-alerta", to, { templateData: { robo: "Planilha de abastecimento (SharePoint)", motivo, link: `${URL_PUBLICA}/manutencao/robos` }, idempotencyKey: `planilha-falha-${d.execucaoId}-${to}` }); } catch (e) { console.error("planilha alerta", e); }
              }
            }
            if (!d.tentar) return Response.json({ ok: true, retentativa: false, situacao: d.situacao });
          }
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
