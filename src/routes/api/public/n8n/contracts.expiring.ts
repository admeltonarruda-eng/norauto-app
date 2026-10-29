import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyN8nSignature, CORS_HEADERS, JSON_CORS } from "@/lib/n8n-auth";

export const Route = createFileRoute("/api/public/n8n/contracts/expiring")({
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

        // Default thresholds: 90/60/30 dias
        const { data: p, success } = z.object({
          thresholds_days: z.array(z.number().int().positive()).optional()
        }).safeParse(body ? JSON.parse(body) : {});

        const thresholds = success && p.thresholds_days ? p.thresholds_days : [90, 60, 30];
        const maxDays = Math.max(...thresholds);

        const today = new Date();
        const limit = new Date(today.getTime() + maxDays * 86400000).toISOString().slice(0, 10);

        const { data, error } = await supabaseAdmin
          .from("contracts")
          .select(
            "id, numero_contrato, contratada, cnpj, data_vencimento, status, gestor_id, fiscal_id, profiles_gestor:gestor_id(full_name, email), profiles_fiscal:fiscal_id(full_name, email)"
          )
          .eq("status", "ativo")
          .lte("data_vencimento", limit)
          .gte("data_vencimento", today.toISOString().slice(0, 10))
          .order("data_vencimento", { ascending: true });

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: JSON_CORS,
          });
        }

        const items = (data ?? []).map((c: any) => {
          const dias = Math.ceil(
            (new Date(c.data_vencimento).getTime() - today.getTime()) / 86400000
          );
          const faixa = thresholds.sort((a, b) => a - b).find((t) => dias <= t) ?? null;
          return {
            contract_id: c.id,
            numero_contrato: c.numero_contrato,
            contratada: c.contratada,
            cnpj: c.cnpj,
            data_vencimento: c.data_vencimento,
            dias_para_vencer: dias,
            faixa_alerta_dias: faixa,
            gestor: c.profiles_gestor ?? null,
            fiscal: c.profiles_fiscal ?? null,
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
