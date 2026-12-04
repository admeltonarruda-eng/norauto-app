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
        const { ROBOS, avaliarRobo, precisaAtencao, alertasFilaCupons, deveRetentar, confere, statusRodada, lerEpisodiosRetentativa, atualizarEpisodiosRetentativa } = await import("@/lib/saude-robos");
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        const { buscarTodas } = await import("@/lib/buscar-todas");
        let retentativasPorRobo: import("@/lib/saude-robos").EpisodiosRetentativa = {};
        let resultadoAnterior: Record<string, unknown> = {};
        let metadadosLidos = false;
        const falhas: string[] = [];
        try {
          const limite = new Date(Date.now() - 15 * 60e3).toISOString();
          const fim = { status: "erro", erro: "Interrompida antes de terminar (encerrada pelo vigia).", concluido_em: new Date().toISOString() };
          const [a, f] = await Promise.all([
            db.from("abastecimento_sync_execucoes").update(fim).eq("status", "rodando").lt("iniciado_em", limite).select("id"),
            db.from("fin_sync_execucoes").update(fim).eq("status", "rodando").lt("iniciado_em", limite).select("id"),
          ]);
          confere(a, "Encerrar sincronizações de abastecimento presas");
          confere(f, "Encerrar sincronizações financeiras presas");
          const { data: locks } = confere(await db.from("automation_locks").select("name,locked_until,last_run_at,last_status,last_error,last_ok_at,last_result"), "Consultar saúde dos robôs");
          const anterior = locks?.find((l) => l.name === "vigia-robos")?.last_result;
          resultadoAnterior = anterior && typeof anterior === "object" && !Array.isArray(anterior) ? anterior as Record<string, unknown> : {};
          retentativasPorRobo = lerEpisodiosRetentativa(resultadoAnterior);
          metadadosLidos = true;
          const saude = ROBOS.filter((r) => r.nome !== "vigia-robos").map((r) => avaliarRobo(r, locks?.find((l) => l.name === r.nome)));
          retentativasPorRobo = atualizarEpisodiosRetentativa(saude, retentativasPorRobo);
          const persistirEpisodios = async () => {
            confere(await db.from("automation_locks").upsert({ name: "vigia-robos", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar registro do vigia");
            const gravado = confere(await db.from("automation_locks").update({ last_result: { ...resultadoAnterior, retentativasPorRobo } as never }).eq("name", "vigia-robos").select("name"), "Preservar janela de retentativa");
            if (!gravado.data?.length) throw new Error("Registro do vigia ausente ao preservar retentativas.");
          };
          await persistirEpisodios();
          const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Belem" }) : "nunca");
          const atencao: { robo: string; status: string; motivo: string; detalhe?: string }[] = saude.filter(precisaAtencao).map((s) => {
            const l = locks?.find((x) => x.name === s.robo.nome);
            return { robo: s.robo.titulo, status: s.status, motivo: s.motivo, detalhe: [`Robô (código): ${s.robo.nome}`, `Situação: ${s.status}`, `Motivo: ${s.motivo}`, `Última execução: ${fmt(l?.last_run_at)}`, `Último sucesso: ${fmt(l?.last_ok_at)}`, `Último status gravado: ${l?.last_status ?? "—"}`, `Último erro: ${l?.last_error ?? "—"}`, `Trava até: ${fmt(l?.locked_until)}`].join("\n") };
          });
          // Fila de cupons: sem progresso ou com falhas acumuladas
          const [fotos, leit] = await Promise.all([
            db.from("frota_abastecimentos").select("id", { count: "exact", head: true }).not("foto_cupom", "is", null),
            buscarTodas<{ status: string; lido_em: string }>((de, ate) => db.from("abastecimento_cupom_leituras").select("status,lido_em").order("id").range(de, ate)),
          ]);
          const { count: comFoto } = confere(fotos, "Contar cupons recebidos");
          const dia = Date.now() - 864e5;
          const ultimaLeitura = (leit ?? []).reduce<string | null>((m, l) => (!m || l.lido_em > m ? l.lido_em : m), null);
          const erros = (leit ?? []).filter((l) => l.status === "erro");
          const lockCupom = locks?.find((l) => l.name === "cupom-ia");
          for (const al of alertasFilaCupons({ naFila: Math.max(0, (comFoto ?? 0) - (leit?.length ?? 0)), ultimaLeitura, erros: erros.length, erros24h: erros.filter((l) => Date.parse(l.lido_em) > dia).length, ultimaExecucao: lockCupom?.last_run_at ?? null })) {
            atencao.push({ robo: "Fila de cupons", status: al.tipo === "erros" ? "erro" : "atrasado", motivo: al.motivo });
          }
          // Sem cupom novo há 24 h (robô OK, mas nada chega dos motoristas)
          const { data: ult } = confere(await db.from("frota_abastecimentos").select("created_at").not("foto_cupom", "is", null).order("created_at", { ascending: false }).limit(1), "Consultar último cupom");
          const ultCupom = ult?.[0]?.created_at;
          if (!ultCupom || Date.parse(ultCupom) < dia) atencao.push({ robo: "Entrada de cupons", status: "atrasado", motivo: `nenhum cupom novo enviado há mais de 24 h${ultCupom ? ` (último em ${new Date(ultCupom).toLocaleString("pt-BR", { timeZone: "America/Belem" })})` : ""}` });
          const { count: kmSusp } = confere(await db.from("frota_abastecimentos").select("id", { count: "exact", head: true }).eq("km_suspeito", true), "Contar km suspeitos");
          if ((kmSusp ?? 0) > 0) atencao.push({ robo: "Km suspeito", status: "atrasado", motivo: `${kmSusp} abastecimento(s) com km suspeito aguardando conferência do hodômetro` });
          // Avisa TI/admin/gerente geral por e-mail — 1 por robô por dia
          let avisados = 0;
          if (atencao.length) {
            const { data: papeis } = confere(await db.from("user_roles").select("user_id").in("role", ["admin", "ti", "gerente_geral"]), "Consultar responsáveis pelos alertas");
            const ids = [...new Set((papeis ?? []).map((p) => p.user_id))];
            const { data: perfis } = ids.length ? confere(await db.from("profiles").select("email").in("id", ids), "Consultar destinatários") : { data: [] };
            const emails = [...new Set((perfis ?? []).map((p) => p.email).filter((e): e is string => !!e))];
            const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
            const hoje = new Date().toISOString().slice(0, 10);
            for (const a of atencao) for (const to of emails) {
              try { const envio = await sendTemplateEmail("robo-alerta", to, { templateData: { robo: a.robo, motivo: a.motivo, link: `${(await import("@/lib/url-publica")).URL_PUBLICA}/admin` }, idempotencyKey: `robo-alerta-${a.robo}-${hoje}-${to}` }); if (envio.sent) avisados++; } catch (e) { console.error("robo-alerta", e); falhas.push("Falha ao enviar alerta do vigia."); }
            }
          }
          // Abre chamado para o TI (1 aberto por robô; não repete enquanto não for resolvido)
          let chamadosAbertos = 0;
          const presas = (a.data?.length ?? 0) + (f.data?.length ?? 0);
          const paraChamado = atencao.filter((a) => a.robo !== "Km suspeito");
          if (paraChamado.length) {
            const { data: setor } = confere(await db.from("chamado_setores").select("id").eq("nome", "TI").maybeSingle(), "Consultar setor TI");
            const { data: serv } = setor ? confere(await db.from("chamado_servicos").select("id").eq("setor_id", setor.id).eq("nome", "Sistemas").maybeSingle(), "Consultar serviço Sistemas") : { data: null };
            const { data: adm } = confere(await db.from("user_roles").select("user_id").in("role", ["ti", "admin"]).order("role", { ascending: false }).limit(1), "Consultar solicitante do chamado");
            const solicitante = adm?.[0]?.user_id;
            if (setor && serv && solicitante) {
              for (const a of paraChamado) {
                const titulo = `[Robô] ${a.robo} — ${a.status === "erro" ? "parado com erro" : "atrasado"}`;
                const { count } = confere(await db.from("chamados").select("id", { count: "exact", head: true }).ilike("titulo", `[Robô] ${a.robo} —%`).not("status", "in", "(resolvido,encerrado,cancelado)"), "Verificar chamado existente");
                if (count) continue;
                const descricao = [`Chamado aberto automaticamente pelo vigia dos robôs em ${fmt(new Date().toISOString())}.`, "", a.detalhe ?? `Motivo: ${a.motivo}`, "", `Robôs com atenção nesta rodada: ${atencao.map((x) => x.robo).join(", ")}`, `Execuções presas encerradas agora: ${presas}`, "", "O que verificar: painel Admin → Robôs (histórico e etapas), conexão SharePoint/Monday, créditos de IA e se o app está publicado."].join("\n");
                const { error: ec } = await db.from("chamados").insert({ setor_id: setor.id, servico_id: serv.id, titulo, descricao, impacto: "alto", urgencia: a.status === "erro" ? "alta" : "media", prioridade: "P2", solicitante_id: solicitante, solicitante_nome: "Robô vigia (automático)", prazo_resposta: new Date().toISOString(), prazo_solucao: new Date().toISOString() });
                if (ec) { console.error("chamado robô", ec.message); falhas.push("Falha ao abrir chamado do vigia."); } else chamadosAbertos++;
              }
            }
          }
          // Novas tentativas automáticas (mesma rotina do agendador; regra em deveRetentar)
          const retentados: { robo: string; ok: boolean; iniciado?: boolean }[] = [];
          for (const s of saude.filter((x) => deveRetentar(x, new Date(), retentativasPorRobo[x.robo.nome]))) {
            // Reserva o intervalo antes do efeito. Não libera leases de outro trabalho.
            const episodio = retentativasPorRobo[s.robo.nome];
            if (!episodio) continue;
            episodio.ultimaTentativa = new Date().toISOString();
            await persistirEpisodios();
            try {
              const { rodarRobo } = await import("@/lib/robo-rotas.server");
              const inicio = Date.now();
              const r = await rodarRobo(s.robo.nome);
              const corpo = await r.json().catch(() => null);
              const { data: lock } = confere(await db.from("automation_locks")
                .select("last_status,last_error,last_run_at,locked_until").eq("name", s.robo.nome).maybeSingle(), "Consultar retentativa");
              const { resultadoAcionamento } = await import("@/lib/saude-robos");
              const resultado = resultadoAcionamento(r.status, corpo, lock, inicio);
              retentados.push({ robo: s.robo.nome, ok: resultado.ok, iniciado: resultado.status === "rodando" });
              if (!resultado.ok && resultado.status !== "rodando") falhas.push(`Retentativa de ${s.robo.titulo} sem sucesso confirmado.`);
            } catch (e) {
              console.error("retentativa", s.robo.nome, e);
              falhas.push(`Falha na retentativa de ${s.robo.titulo}.`);
              retentados.push({ robo: s.robo.nome, ok: false });
            }
          }
          const resultado = { retentativasPorRobo, retentados, avisados, chamadosAbertos, presas_encerradas: (a.data?.length ?? 0) + (f.data?.length ?? 0), atencao, falhas };
          const status = statusRodada(null, falhas);
          await finalizarRobo(db, "vigia-robos", status, falhas.length ? falhas.join("; ") : null, resultado);
          return Response.json({ ok: status === "ok", ...resultado }, { status: status === "ok" ? 200 : 207 });
        } catch (e) {
          console.error("vigia-robos", e);
          // Sem leitura válida, não apaga o mapa existente tentando registrar um erro.
          if (metadadosLidos) try {
            await finalizarRobo(db, "vigia-robos", "erro", e instanceof Error ? e.message : String(e), { ...resultadoAnterior, retentativasPorRobo });
          } catch (registroErro) { console.error("Falha ao registrar erro do vigia", registroErro); }
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
