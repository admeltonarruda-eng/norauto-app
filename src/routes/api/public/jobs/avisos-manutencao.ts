import { createFileRoute } from "@tanstack/react-router";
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
        const { deveAvisar, primeiroEmail } = await import("@/lib/aviso-manutencao");
        const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
        const { URL_PUBLICA } = await import("@/lib/url-publica");
        const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
        let enviados = 0, pulados = 0, falhas = 0;
        try {
          const { data: ags, error } = await d.from("manut_preventivas_agendadas")
            .select("id,veiculo_id,planos,proxima_data,proximo_km,status,aviso_cliente_situacao")
            .is("os_gerada_id", null).not("status", "in", "(cancelada,concluida,gerada)").limit(5000);
          if (error) throw error;
          const ids = [...new Set((ags ?? []).map((a) => a.veiculo_id))];
          const veics = new Map<string, { id: string; placa: string; km_atual: number | null; contract_id: string | null }>();
          for (let i = 0; i < ids.length; i += 200) {
            const { data } = await d.from("manut_veiculos").select("id,placa,km_atual,contract_id,ativo").in("id", ids.slice(i, i + 200)).eq("ativo", true);
            for (const v of data ?? []) veics.set(v.id, v);
          }
          const cids = [...new Set([...veics.values()].map((v) => v.contract_id).filter((x): x is string => !!x))];
          const { data: cs } = cids.length ? await d.from("contracts").select("id,area_cliente_qr,cliente_emails").in("id", cids) : { data: [] };
          const contratos = new Map((cs ?? []).map((c) => [c.id, c]));
          for (const a of ags ?? []) {
            const v = veics.get(a.veiculo_id); const c = v?.contract_id ? contratos.get(v.contract_id) : null;
            const email = c?.area_cliente_qr ? primeiroEmail(c.cliente_emails) : null;
            if (!v || !email) { pulados++; continue; }
            const p = previsaoDeAgendamento({ codigo: (a.planos ?? [])[0] ?? "", nome: "", proximoKm: a.proximo_km, proximaData: a.proxima_data }, v.km_atual ?? 0, hoje);
            const sit = v.km_atual == null && a.proxima_data == null ? null : deveAvisar(p.situacao, a.aviso_cliente_situacao);
            if (!sit) continue;
            const { data: tk } = await d.from("manut_qr_tokens").select("token").eq("veiculo_id", v.id).eq("ativo", true).limit(1).maybeSingle();
            try {
              const r = await sendTemplateEmail("manutencao-aviso", email, {
                templateData: { placa: v.placa, plano: (a.planos ?? []).join(", ") || "Preventiva", situacao: sit,
                  kmPrevisto: a.proximo_km?.toLocaleString("pt-BR"), dataPrevista: a.proxima_data?.split("-").reverse().join("/"), kmAtual: v.km_atual?.toLocaleString("pt-BR"),
                  link: tk?.token ? `${URL_PUBLICA}/c/${tk.token}` : undefined },
                idempotencyKey: `manutencao-aviso-${a.id}-${sit}`,
              });
              // Suprimido (descadastrado) também marca como avisado para não tentar todo dia.
              await d.from("manut_preventivas_agendadas").update({ aviso_cliente_situacao: sit, aviso_cliente_em: new Date().toISOString() }).eq("id", a.id);
              if (r.sent) enviados++; else pulados++;
            } catch (e) { falhas++; console.error("avisos-manutencao send failed", a.id, e); }
          }
          return Response.json({ ok: falhas === 0, enviados, pulados, falhas }, { status: falhas ? 207 : 200 });
        } catch (e) {
          console.error("avisos-manutencao failed", e);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
