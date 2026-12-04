import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { confere } from "@/lib/saude-robos";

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
          const corpo = (await request.json().catch(() => ({}))) as { modo?: string };
          if (corpo.modo === "retentativa") {
            // Nova tentativa automática: só age se a última rodada automática falhou ou ultrapassou o limite.
            const { decidirRetentativa } = await import("@/lib/planilha-retentativa");
            const { data: execs } = confere(await supabaseAdmin.from("abastecimento_sync_execucoes").select("id,status,gatilho,iniciado_em,concluido_em,erro").eq("gatilho", "automatico").order("iniciado_em", { ascending: false }).limit(10), "Consultar execuções para retentativa");
            const d = decidirRetentativa(execs ?? [], Date.now());
            if (d.alertar && d.execucaoId) {
              if (d.situacao === "estourou") {
                confere(await supabaseAdmin.from("abastecimento_sync_execucoes").update({ status: "erro", erro: "Ultrapassou o limite de execução (cortada).", concluido_em: new Date().toISOString() }).eq("id", d.execucaoId).eq("status", "rodando"), "Registrar execução interrompida");
                // Não liberar lease por idade do histórico: uma rodada mais nova pode estar viva.
              }
              const { data: papeis } = confere(await supabaseAdmin.from("user_roles").select("user_id").in("role", ["admin", "ti", "gerente_geral"]), "Consultar responsáveis pela planilha");
              const ids = [...new Set((papeis ?? []).map((x) => x.user_id))];
              const { data: perfis } = ids.length ? confere(await supabaseAdmin.from("profiles").select("email").in("id", ids), "Consultar destinatários da planilha") : { data: [] };
              const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
              const { URL_PUBLICA } = await import("@/lib/url-publica");
              const motivo = `${d.motivo}. ${d.tentar ? `Nova tentativa automática em andamento (${d.falhasSeguidas}ª falha seguida).` : `Foram ${d.falhasSeguidas} falhas seguidas: as novas tentativas pararam até a próxima rodada normal ou "Forçar agora".`}`;
              for (const to of new Set((perfis ?? []).map((x) => x.email).filter((e): e is string => !!e))) {
                try { await sendTemplateEmail("robo-alerta", to, { templateData: { robo: "Planilha de abastecimento (SharePoint)", motivo, link: `${URL_PUBLICA}/manutencao/robos` }, idempotencyKey: `planilha-falha-${d.execucaoId}-${to}` }); } catch (e) { console.error("planilha alerta", e); }
              }
            }
            if (!d.tentar) return Response.json({ ok: true, retentativa: false, situacao: d.situacao });
          }
          // Roda inteiro dentro da chamada (como o "Forçar agora"), sem segundo plano que pode ser cortado.
          const { registrarFalhaRobo } = await import("@/lib/robo-execucao.server");
          const job = sincronizarPlanilhaAbastecimento(supabaseAdmin, "automatico", null).catch(async (e) => {
            await registrarFalhaRobo(supabaseAdmin, "abastecimento_planilha_sharepoint", e);
            throw e;
          });
          const avisar = async (motivo: string, chave: string) => {
            try {
              const { data: papeis } = confere(await supabaseAdmin.from("user_roles").select("user_id").in("role", ["admin", "ti", "gerente_geral"]), "Consultar responsáveis pela planilha");
              const ids = [...new Set((papeis ?? []).map((x) => x.user_id))];
              const { data: perfis } = ids.length ? confere(await supabaseAdmin.from("profiles").select("email").in("id", ids), "Consultar destinatários da planilha") : { data: [] };
              const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
              const { URL_PUBLICA } = await import("@/lib/url-publica");
              for (const to of new Set((perfis ?? []).map((x) => x.email).filter((e): e is string => !!e))) {
                await sendTemplateEmail("robo-alerta", to, { templateData: { robo: "Planilha de abastecimento (SharePoint)", motivo, link: `${URL_PUBLICA}/manutencao/robos` }, idempotencyKey: `planilha-fim-${chave}-${to}` }).catch((e) => console.error("planilha aviso", e));
              }
            } catch (e) { console.error("planilha aviso", e); }
          };
          const inicio = new Date().toISOString();
          let r: Awaited<typeof job>;
          try { r = await job; } catch (e) {
            await avisar(`A rodada agendada falhou: ${e instanceof Error ? e.message : String(e)}`, inicio);
            throw e;
          }
          if (r.status !== "ignorado") await avisar(r.status === "ok" ? "A rodada agendada terminou com sucesso." : r.status === "parcial" ? "A rodada agendada terminou parcialmente. Veja os detalhes na tela dos robôs." : "A rodada agendada terminou com erro. Veja os detalhes na tela dos robôs.", inicio);
          return Response.json({ ok: r.status === "ok", ...r }, { status: r.status === "erro" ? 502 : r.status === "parcial" ? 207 : 200 });
        } catch (e) {
          console.error("abastecimento-planilha failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
