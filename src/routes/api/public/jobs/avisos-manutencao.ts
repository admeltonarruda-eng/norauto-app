import { createFileRoute } from "@tanstack/react-router";
import { confere, statusRodada } from "@/lib/saude-robos";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário: avisa por e-mail o cliente quando uma manutenção programada fica próxima ou vence (km ou tempo). */
export const Route = createFileRoute("/api/public/jobs/avisos-manutencao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: d } = await import("@/integrations/supabase/client.server");
        const { previsaoDeAgendamento } = await import("@/lib/manutencao");
        const { deveAvisar } = await import("@/lib/aviso-manutencao");
        const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
        const { URL_PUBLICA } = await import("@/lib/url-publica");
        const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
        const { finalizarRobo } = await import("@/lib/robo-execucao.server");
        let enviados = 0, pulados = 0;
        const erros: string[] = [];
        const falhar = (contexto: string, e: unknown) => { erros.push(`${contexto}: ${e instanceof Error ? e.message : String(e)}`); console.error(contexto, e); };
        try {
          confere(await d.from("automation_locks").upsert({ name: "avisos-manutencao", locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar rodada");
          const { data: ags, error } = await d.from("manut_preventivas_agendadas")
            .select("id,veiculo_id,planos,proxima_data,proximo_km,status,aviso_cliente_situacao")
            .is("os_gerada_id", null).not("status", "in", "(cancelada,concluida,gerada)").limit(5000);
          if (error) throw error;
          const ids = [...new Set((ags ?? []).map((a) => a.veiculo_id))];
          const veics = new Map<string, { id: string; placa: string; km_atual: number | null; contract_id: string | null }>();
          for (let i = 0; i < ids.length; i += 200) {
            const { data } = confere(await d.from("manut_veiculos").select("id,placa,km_atual,contract_id,ativo").in("id", ids.slice(i, i + 200)).eq("ativo", true), "Ler veículos");
            for (const v of data ?? []) veics.set(v.id, v);
          }
          const cids = [...new Set([...veics.values()].map((v) => v.contract_id).filter((x): x is string => !!x))];
          const { data: cs } = cids.length ? confere(await d.from("contracts").select("id,area_cliente_qr").in("id", cids), "Ler contratos") : { data: [] };
          const contratos = new Map((cs ?? []).map((c) => [c.id, c]));
          const inscritos = new Map<string, string[]>();
          for (let i = 0; i < ids.length; i += 200) {
            const { data } = confere(await d.from("manut_cliente_placas").select("veiculo_id,contract_id,email_normalizado").in("veiculo_id", ids.slice(i, i + 200)), "Ler inscritos");
            for (const x of data ?? []) { const v = veics.get(x.veiculo_id); if (v && v.contract_id === x.contract_id) inscritos.set(x.veiculo_id, [...(inscritos.get(x.veiculo_id) ?? []), x.email_normalizado]); }
          }
          // Destinos de cada dono: o próprio e-mail (salvo se desligado) + e-mails extras já confirmados.
          const { data: extras } = cids.length ? confere(await d.from("manut_cliente_avisos_emails").select("contract_id,dono_email,email,ativo,confirmado_em").in("contract_id", cids), "Ler destinos confirmados") : { data: [] };
          const destinos = (cid: string, dono: string) => {
            const rs = (extras ?? []).filter((x) => x.contract_id === cid && x.dono_email === dono);
            const proprioOff = rs.some((x) => x.email === dono && !x.ativo);
            return [...(proprioOff ? [] : [dono]), ...rs.filter((x) => x.email !== dono && x.ativo && x.confirmado_em).map((x) => x.email)];
          };
          for (const a of ags ?? []) {
            const v = veics.get(a.veiculo_id); const c = v?.contract_id ? contratos.get(v.contract_id) : null;
            const pares = c?.area_cliente_qr && v ? [...new Set(inscritos.get(v.id) ?? [])].flatMap((dono) => destinos(v.contract_id!, dono).map((email) => ({ dono, email }))) : [];
            const vistos = new Set<string>();
            const envios = pares.filter((x) => (vistos.has(x.email) ? false : (vistos.add(x.email), true)));
            const emails = envios.map((x) => x.email);
            if (!v || !emails.length) { pulados++; continue; }
            const p = previsaoDeAgendamento({ codigo: (a.planos ?? [])[0] ?? "", nome: "", proximoKm: a.proximo_km, proximaData: a.proxima_data }, v.km_atual ?? 0, hoje);
            const sit = v.km_atual == null && a.proxima_data == null ? null : deveAvisar(p.situacao, a.aviso_cliente_situacao);
            if (!sit) continue;
            let tk;
            try { ({ data: tk } = confere(await d.from("manut_qr_tokens").select("token").eq("veiculo_id", v.id).eq("ativo", true).limit(1).maybeSingle(), "Ler token do aviso")); }
            catch (e) { falhar("Ler token do aviso", e); continue; }
            let algumaFalha = false;
            const registro = (email: string, dono: string, status: string, erro: string | null) => d.from("manut_cliente_avisos_enviados").insert({
              contract_id: v.contract_id!, email_normalizado: email, dono_email: dono, veiculo_id: v.id, placa: v.placa, agendamento_id: a.id,
              plano: (a.planos ?? []).join(", ") || "Preventiva", situacao: sit, km_previsto: a.proximo_km, data_prevista: a.proxima_data, status, erro });
            for (const { email, dono } of envios) {
              let r;
              try {
              r = await sendTemplateEmail("manutencao-aviso", email, {
                templateData: { placa: v.placa, plano: (a.planos ?? []).join(", ") || "Preventiva", situacao: sit,
                  kmPrevisto: a.proximo_km?.toLocaleString("pt-BR"), dataPrevista: a.proxima_data?.split("-").reverse().join("/"), kmAtual: v.km_atual?.toLocaleString("pt-BR"),
                  link: tk?.token ? `${URL_PUBLICA}/c/${tk.token}` : undefined },
                idempotencyKey: `manutencao-aviso-${a.id}-${sit}-${email}`,
              });
              } catch (e) {
                algumaFalha = true; falhar("Enviar aviso", e);
                try { confere(await registro(email, dono, "falha", (e instanceof Error ? e.message : String(e)).slice(0, 300)), "Registrar falha do aviso"); }
                catch (persistencia) { falhar("Registrar falha do aviso", persistencia); }
                continue;
              }
              if (r.sent) enviados++; else pulados++;
              try { confere(await registro(email, dono, r.sent ? "enviado" : "suprimido", r.sent ? null : "Destinatário pediu para não receber e-mails"), "Registrar aviso"); }
              catch (e) { algumaFalha = true; falhar("Registrar aviso", e); }
            }
            // Falha de auditoria também impede marcar a agenda como avisada.
            if (!algumaFalha) try {
              confere(await d.from("manut_preventivas_agendadas").update({ aviso_cliente_situacao: sit, aviso_cliente_em: new Date().toISOString() }).eq("id", a.id), "Marcar agenda avisada");
            } catch (e) { falhar("Marcar agenda avisada", e); }
          }
          await finalizarRobo(d, "avisos-manutencao", statusRodada(null, erros), erros.join("; ") || null, { enviados, pulados, falhas: erros.length });
          return Response.json({ ok: erros.length === 0, enviados, pulados, falhas: erros.length }, { status: erros.length ? 207 : 200 });
        } catch (e) {
          console.error("avisos-manutencao failed", e);
          try { await finalizarRobo(d, "avisos-manutencao", "erro", e instanceof Error ? e.message : String(e), { enviados, pulados, falhas: erros.length }); } catch (persistencia) { console.error("Falha ao persistir erro da rodada", persistencia, "Erro original", e); }
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
