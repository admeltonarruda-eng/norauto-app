import { createFileRoute } from "@tanstack/react-router";
import { confere, statusRodada } from "@/lib/saude-robos";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Régua 60/30/7 (diária): avisa gestores por e-mail em cada marco e abre chamado (Operação → Frota) quando o documento vence. */
export const Route = createFileRoute("/api/public/jobs/regua-documentos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { painelDocumentos, marcoRegua, MARCO_REGUA_LABEL } = await import("@/lib/frota-documentos");
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        const falhas: string[] = [];
        const falhar = (contexto: string, e: unknown) => { falhas.push(`${contexto}: ${e instanceof Error ? e.message : String(e)}`); console.error(contexto, e); };
        try {
          confere(await db.from("automation_locks").upsert({ name: "regua-documentos", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar rodada");
          const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // Belém
          const [vs, ts, ds] = await Promise.all([
            db.from("manut_veiculos").select("id,placa,tipo,ativo,filial_id,modelo").eq("ativo", true).limit(10000),
            db.from("frota_doc_tipos").select("id,nome,validade_meses,aviso_dias,obrigatorio,aplica_tipos,ativo"),
            db.from("frota_veiculo_documentos").select("id,veiculo_id,tipo_id,emissao,validade,created_at").limit(50000),
          ]);
          if (vs.error || ts.error || ds.error) throw new Error((vs.error ?? ts.error ?? ds.error)!.message);
          const linhas = painelDocumentos(vs.data as never, ts.data as never, ds.data as never, hoje)
            .filter((l) => l.doc && l.situacao !== "sem_validade")
            .map((l) => ({ l, m: marcoRegua(l.dias) }))
            .filter((x) => x.m);
          const { data: papeis } = confere(await db.from("user_roles").select("user_id").in("role", ["gestor", "gerente_geral", "admin"]), "Ler destinatários");
          const ids = [...new Set((papeis ?? []).map((p) => p.user_id))];
          const { data: perfis } = ids.length ? confere(await db.from("profiles").select("email").in("id", ids), "Ler e-mails dos destinatários") : { data: [] };
          const emails = [...new Set((perfis ?? []).map((p) => p.email).filter((e): e is string => !!e))];
          const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
          const { URL_PUBLICA } = await import("@/lib/url-publica");
          const { marcoPrazoMulta } = await import("@/lib/multas");
          const { data: multas } = confere(await db.from("frota_multas").select("id,veiculo_id,auto_infracao,prazo_indicacao,situacao,condutor_nome").eq("situacao", "aberta").not("prazo_indicacao", "is", null).limit(5000), "Ler multas");
          const vencidos = linhas.filter((x) => x.m === "vencido");
          const prepararChamados = async () => {
            const { data: setor } = confere(await db.from("chamado_setores").select("id").eq("nome", "Operação").maybeSingle(), "Ler setor de chamados");
            const { data: serv } = setor ? confere(await db.from("chamado_servicos").select("id").eq("setor_id", setor.id).eq("nome", "Frota").maybeSingle(), "Ler serviço de chamados") : { data: null };
            const { data: adm } = confere(await db.from("user_roles").select("user_id").in("role", ["gerente_geral", "admin"]).limit(1), "Ler solicitante de chamados");
            const solicitante = adm?.[0]?.user_id;
            return { setor, serv, solicitante };
          };
          const { setor, serv, solicitante } = vencidos.length ? await prepararChamados() : { setor: null, serv: null, solicitante: undefined };
          if (vencidos.length && (!setor || !serv || !solicitante)) falhas.push("Não foi possível abrir chamados: setor, serviço ou solicitante ausente");
          let avisados = 0, chamados = 0;
          for (const { l, m } of linhas) {
            const quando = l.dias! < 0 ? `venceu há ${-l.dias!} dia(s)` : `vence em ${l.dias} dia(s)`;
            const motivo = `${l.tipo.nome} da placa ${l.veiculo.placa} ${quando} (validade ${l.doc!.validade}). ${MARCO_REGUA_LABEL[m!]}.`;
            // 1 e-mail por documento × marco (a chave impede repetir o mesmo marco)
            for (const to of emails) {
              try { const r = await sendTemplateEmail("robo-alerta", to, { templateData: { robo: "Documento do veículo", motivo, link: `${URL_PUBLICA}/frota` }, idempotencyKey: `regua-doc-${l.doc!.id}-${m}-${to}` }); if (r.sent) avisados++; } catch (e) { falhar("Enviar régua de documento", e); }
            }
          }
          // Multas: prazo de indicação do condutor em D-5, D-2 ou vencido (1 e-mail por multa × marco)
          const placaDe = new Map((vs.data ?? []).map((v) => [v.id, v.placa]));
          let multasAvisadas = 0;
          for (const mt of multas ?? []) {
            const { marco, dias } = marcoPrazoMulta(mt.prazo_indicacao, hoje, mt.situacao);
            if (marco !== "D-5" && marco !== "D-2" && marco !== "vencido") continue;
            const motivo = `Multa ${mt.auto_infracao ?? ""} da placa ${placaDe.get(mt.veiculo_id) ?? "—"}: prazo para indicar o condutor ${dias! < 0 ? `venceu há ${-dias!} dia(s)` : `vence em ${dias} dia(s)`} (${mt.prazo_indicacao}). Condutor: ${mt.condutor_nome ?? "não identificado"}.`;
            for (const to of emails) {
              try { const r = await sendTemplateEmail("robo-alerta", to, { templateData: { robo: `Multa ${marco}`, motivo, link: `${URL_PUBLICA}/gestao-frota` }, idempotencyKey: `multa-${mt.id}-${marco}-${to}` }); if (r.sent) multasAvisadas++; } catch (e) { falhar("Enviar aviso de multa", e); }
            }
          }
          if (vencidos.length) {
            if (setor && serv && solicitante) for (const { l } of vencidos) {
              const titulo = `[Documento vencido] ${l.veiculo.placa} — ${l.tipo.nome}`;
              try {
              const { count } = confere(await db.from("chamados").select("id", { count: "exact", head: true }).eq("titulo", titulo).not("status", "in", "(resolvido,encerrado,cancelado)"), "Verificar chamado existente");
              if (count) continue;
              const descricao = [`Chamado aberto automaticamente pela régua de documentos em ${hoje}.`, "", `Placa: ${l.veiculo.placa}${l.veiculo.modelo ? ` (${l.veiculo.modelo})` : ""}`, `Documento: ${l.tipo.nome}${l.exigido ? " (obrigatório)" : ""}`, `Validade: ${l.doc!.validade} — vencido há ${-l.dias!} dia(s)`, "", "O que fazer: renovar o documento e lançar o novo em Gestão da frota → Documentos e validades."].join("\n");
              const { error: ec } = await db.from("chamados").insert({ setor_id: setor.id, servico_id: serv.id, titulo, descricao, impacto: l.exigido ? "alto" : "medio", urgencia: "alta", prioridade: "P2", solicitante_id: solicitante, solicitante_nome: "Régua de documentos (automático)", prazo_resposta: new Date().toISOString(), prazo_solucao: new Date().toISOString() });
              confere({ error: ec }, "Abrir chamado do documento"); chamados++;
              } catch (e) { falhar("Chamado do documento", e); }
            }
          }
          const resultado = { multasAvisadas, na_regua: linhas.length, vencidos: vencidos.length, avisados, chamados, falhas: falhas.length };
          await finalizarRobo(db, "regua-documentos", statusRodada(null, falhas), falhas.join("; ") || null, resultado);
          return Response.json({ ok: falhas.length === 0, ...resultado }, { status: falhas.length ? 207 : 200 });
        } catch (e) {
          try { await finalizarRobo(db, "regua-documentos", "erro", e instanceof Error ? e.message : String(e), null); } catch (persistencia) { console.error("Falha ao persistir erro da rodada", persistencia, "Erro original", e); }
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
    },
  },
});
