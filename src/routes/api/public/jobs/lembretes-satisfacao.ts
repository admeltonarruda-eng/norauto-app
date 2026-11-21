import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Robô diário: lembra quem ainda não respondeu a avaliação, respeitando intervalo e máximo de lembretes de cada contrato. */
export const Route = createFileRoute("/api/public/jobs/lembretes-satisfacao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin: d } = await import("@/integrations/supabase/client.server");
        const { resolverConfig, deveLembrar, perguntasAtivas } = await import("@/lib/satisfacao-cliente");
        const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
        const { URL_PUBLICA } = await import("@/lib/url-publica");
        const { registrarRodadaRobo } = await import("@/lib/robo-execucao.server");
        let enviados = 0, pulados = 0, falhas = 0;
        try {
          const { data: insc, error } = await d.from("manut_cliente_placas").select("contract_id,email_normalizado,veiculo_id").limit(10000);
          if (error) throw error;
          const pares = new Map<string, { contract_id: string; email: string; veiculo_id: string }>();
          for (const x of insc ?? []) { const k = `${x.contract_id}|${x.email_normalizado}`; if (!pares.has(k)) pares.set(k, { contract_id: x.contract_id, email: x.email_normalizado, veiculo_id: x.veiculo_id }); }
          const cids = [...new Set([...pares.values()].map((p) => p.contract_id))];
          if (!cids.length) { await registrarRodadaRobo(d, "lembretes-satisfacao", "ok", null, { enviados, pulados, falhas }); return Response.json({ ok: true, enviados, pulados, falhas }); }
          const [{ data: cs }, { data: cfgs }, { data: resp }, { data: lems }] = await Promise.all([
            d.from("contracts").select("id,contratada,area_cliente_qr").in("id", cids),
            d.from("manut_satisfacao_config").select("contract_id,perguntas,intervalo_dias,nota_critica,nps_critico,lembrete_ativo,lembrete_intervalo_dias,lembrete_max"),
            d.from("manut_cliente_satisfacao").select("contract_id,email,created_at").in("contract_id", cids).order("created_at", { ascending: false }).limit(20000),
            d.from("manut_satisfacao_lembretes").select("contract_id,email,enviado_em,status").in("contract_id", cids).eq("status", "enviado").limit(20000),
          ]);
          const padrao = (cfgs ?? []).find((c) => !c.contract_id);
          for (const p of pares.values()) {
            const c = (cs ?? []).find((x) => x.id === p.contract_id);
            if (!c?.area_cliente_qr) { pulados++; continue; }
            const cfg = resolverConfig(padrao, (cfgs ?? []).find((x) => x.contract_id === p.contract_id));
            const ultima = (resp ?? []).find((r) => r.contract_id === p.contract_id && r.email === p.email)?.created_at ?? null;
            const ciclo = (lems ?? []).filter((l) => l.contract_id === p.contract_id && l.email === p.email && (!ultima || l.enviado_em > ultima)).map((l) => l.enviado_em);
            if (!deveLembrar(cfg, ultima, ciclo)) { pulados++; continue; }
            const { data: tk } = await d.from("manut_qr_tokens").select("token").eq("veiculo_id", p.veiculo_id).eq("ativo", true).limit(1).maybeSingle();
            const dia = new Date().toISOString().slice(0, 10);
            try {
              const r = await sendTemplateEmail("satisfacao-lembrete", p.email, {
                templateData: { cliente: c.contratada, perguntas: perguntasAtivas(cfg).length, link: tk?.token ? `${URL_PUBLICA}/c/${tk.token}` : undefined },
                idempotencyKey: `satisfacao-lembrete-${p.contract_id}-${p.email}-${dia}`,
              });
              await d.from("manut_satisfacao_lembretes").insert({ contract_id: p.contract_id, email: p.email, status: r.sent ? "enviado" : "suprimido", erro: r.sent ? null : "Destinatário pediu para não receber e-mails" });
              if (r.sent) enviados++; else pulados++;
            } catch (e) {
              falhas++; console.error("lembretes-satisfacao send failed", e);
              await d.from("manut_satisfacao_lembretes").insert({ contract_id: p.contract_id, email: p.email, status: "falha", erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
            }
          }
          await registrarRodadaRobo(d, "lembretes-satisfacao", falhas ? "parcial" : "ok", falhas ? `${falhas} envio(s) falharam` : null, { enviados, pulados, falhas });
          return Response.json({ ok: falhas === 0, enviados, pulados, falhas }, { status: falhas ? 207 : 200 });
        } catch (e) {
          console.error("lembretes-satisfacao failed", e);
          await registrarRodadaRobo(d, "lembretes-satisfacao", "erro", e instanceof Error ? e.message : String(e), { enviados, pulados, falhas });
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
