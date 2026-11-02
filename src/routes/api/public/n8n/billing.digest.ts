import { createFileRoute } from "@tanstack/react-router";
import { verifyN8nSignature, CORS_HEADERS, JSON_CORS } from "@/lib/n8n-auth";
import { billingStatus, hojeIso } from "@/lib/billing-status";

/** Resumo diário de faturamento por responsável (para o n8n enviar por e-mail/WhatsApp). */
export const Route = createFileRoute("/api/public/n8n/billing/digest")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      POST: async ({ request }) => {
        const body = await request.text();
        if (!verifyN8nSignature(request.headers.get("x-webhook-signature"), body)) {
          return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 401, headers: JSON_CORS });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const hoje = hojeIso();
        const d = new Date();
        const desde = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 4, 1)).toISOString().slice(0, 10);
        const { data, error } = await supabaseAdmin
          .from("billing_cycles")
          .select("id,competencia,bmm_previsto,bmm_enviado_em,nf_prevista,nf_emitida_em,vencimento,pago_em,atraso_cliente,valor_faturado,billing_fronts(nome,responsavel,contracts(contratada,numero_contrato))")
          .gte("competencia", desde)
          .is("pago_em", null)
          .limit(5000);
        if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: JSON_CORS });

        type Linha = { cliente: string; frente: string; contrato: string; status: string; data: string | null; valor: number | null };
        type Grupo = { responsavel: string; emitir_hoje_amanha: Linha[]; atrasados: Linha[]; pagamentos_vencidos: Linha[] };
        const porResp = new Map<string, Grupo>();
        for (const c of (data ?? []) as any[]) {
          const st = billingStatus(c, hoje);
          const resp = c.billing_fronts?.responsavel ?? "Sem responsável";
          const g: Grupo = porResp.get(resp) ?? { responsavel: resp, emitir_hoje_amanha: [], atrasados: [], pagamentos_vencidos: [] };
          const linha: Linha = {
            cliente: c.billing_fronts?.contracts?.contratada ?? "",
            frente: c.billing_fronts?.nome ?? "",
            contrato: c.billing_fronts?.contracts?.numero_contrato ?? "",
            status: st.label,
            data: c.nf_emitida_em ? c.vencimento : c.bmm_enviado_em ? c.nf_prevista : c.bmm_previsto,
            valor: c.valor_faturado,
          };
          if (!c.nf_emitida_em && st.stage === "nf" && st.dias !== null && st.dias >= 0 && st.dias <= 1) g.emitir_hoje_amanha.push(linha);
          else if (st.tone === "danger" && st.stage !== "recebimento") g.atrasados.push(linha);
          else if (st.vencidoDias) g.pagamentos_vencidos.push(linha);
          porResp.set(resp, g);
        }
        const responsaveis = Array.from(porResp.values()).filter((g) => g.emitir_hoje_amanha.length + g.atrasados.length + g.pagamentos_vencidos.length > 0);
        return new Response(JSON.stringify({ data: hoje, responsaveis }), { status: 200, headers: JSON_CORS });
      },
    },
  },
});
