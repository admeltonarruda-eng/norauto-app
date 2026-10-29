import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyN8nSignature, CORS_HEADERS, JSON_CORS } from "@/lib/n8n-auth";

export const Route = createFileRoute("/api/public/n8n/measurements/pending")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      POST: async ({ request }) => {
        const body = await request.text();
        const sig = request.headers.get("x-webhook-signature");
        if (!verifyN8nSignature(sig, body)) {
          return new Response(JSON.stringify({ error: "Invalid signature" }), {
            status: 401,
            headers: JSON_CORS,
          });
        }

        // Optional payload: { days_pending?: number } — default 3 dias
        const { data: p, success } = z.object({
          days_pending: z.number().int().positive().optional()
        }).safeParse(body ? JSON.parse(body) : {});

        const daysPending = success && p.days_pending ? p.days_pending : 3;

        const cutoff = new Date(Date.now() - daysPending * 24 * 60 * 60 * 1000).toISOString();

        const { data: measurements, error } = await supabaseAdmin
          .from("measurements")
          .select(
            "id, competencia, status, valor_bruto, valor_liquido, enviado_em, updated_at, contract_id, contracts:contract_id(numero_contrato, contratada, gestor_id, fiscal_id, analista_id)"
          )
          .in("status", ["enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor"])
          .lt("updated_at", cutoff)
          .order("updated_at", { ascending: true })
          .limit(200);

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: JSON_CORS,
          });
        }

        // Buscar nomes/emails dos responsáveis
        const ids = new Set<string>();
        (measurements ?? []).forEach((m: any) => {
          const c = m.contracts;
          if (c?.gestor_id) ids.add(c.gestor_id);
          if (c?.fiscal_id) ids.add(c.fiscal_id);
          if (c?.analista_id) ids.add(c.analista_id);
        });

        const profilesMap: Record<string, { full_name: string; email: string }> = {};
        if (ids.size > 0) {
          const { data: profs } = await supabaseAdmin
            .from("profiles")
            .select("id, full_name, email")
            .in("id", Array.from(ids));
          (profs ?? []).forEach((p) => {
            profilesMap[p.id] = { full_name: p.full_name, email: p.email };
          });
        }

        const items = (measurements ?? []).map((m: any) => {
          const c = m.contracts ?? {};
          const responsavel =
            m.status === "enviado_fornecedor"
              ? profilesMap[c.fiscal_id]
              : m.status === "em_validacao_fiscal"
                ? profilesMap[c.fiscal_id]
                : m.status === "em_rateio_analista"
                  ? profilesMap[c.analista_id]
                  : m.status === "aprovacao_gestor"
                    ? profilesMap[c.gestor_id]
                    : profilesMap[c.fiscal_id];

          return {
            measurement_id: m.id,
            competencia: m.competencia,
            status: m.status,
            valor_bruto: Number(m.valor_bruto ?? 0),
            valor_liquido: Number(m.valor_liquido ?? 0),
            dias_parada: Math.floor((Date.now() - new Date(m.updated_at).getTime()) / 86400000),
            contrato: {
              id: m.contract_id,
              numero: c.numero_contrato,
              contratada: c.contratada,
            },
            responsavel: responsavel ?? null,
          };
        });

        return new Response(JSON.stringify({ count: items.length, items }), {
          status: 200,
          headers: JSON_CORS,
        });
      },
    },
  },
});
