import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const InputSchema = z.object({
  contractId: z.string().uuid().optional(),
  numeroContrato: z.string().trim().min(1).optional(),
});

export const getMeasurementCcHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => InputSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    let contractIds = data.contractId ? [data.contractId] : [];
    if (!contractIds.length && data.numeroContrato) {
      const { data: contracts, error: contractsError } = await supabase
        .from("contracts")
        .select("id")
        .eq("numero_contrato", data.numeroContrato.trim());
      if (contractsError) throw contractsError;
      contractIds = (contracts ?? []).map((c: { id: string | null }) => c.id).filter((id): id is string => !!id);
    }

    if (!contractIds.length) {
      return { ccByItemId: [], ccByLinha: [] };
    }

    const { data: measurements, error: measError } = await supabase
      .from("measurements")
      .select("id")
      .in("contract_id", contractIds);
    if (measError) throw measError;

    const measurementIds = (measurements ?? []).map((m: { id: string | null }) => m.id).filter((id): id is string => !!id);
    if (!measurementIds.length) {
      return { ccByItemId: [], ccByLinha: [] };
    }

    const countsByItem = new Map<string, Map<string, number>>();
    const countsByLinha = new Map<string, Map<string, number>>();

    const bump = (bucket: Map<string, Map<string, number>>, key: string, cc: string) => {
      if (!key || !cc) return;
      const byCc = bucket.get(key) ?? new Map<string, number>();
      byCc.set(cc, (byCc.get(cc) ?? 0) + 1);
      bucket.set(key, byCc);
    };

    const collapse = (bucket: Map<string, Map<string, number>>) =>
      Array.from(bucket.entries())
        .map(([key, counts]) => {
          const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
          return best ? { key, cc: best } : null;
        })
        .filter((entry): entry is { key: string; cc: string } => !!entry);

    for (let i = 0; i < measurementIds.length; i += 500) {
      const chunk = measurementIds.slice(i, i + 500);
      const [allocRes, itemRes] = await Promise.all([
        supabase
          .from("allocations")
          .select("qqp_item_id,cost_center_codigo")
          .in("measurement_id", chunk),
        supabase
          .from("measurement_items")
          .select("qqp_item_id,qqp_items(linha)")
          .in("measurement_id", chunk),
      ]);

      if (allocRes.error) throw allocRes.error;
      if (itemRes.error) throw itemRes.error;

      const linhaByItemId = new Map<string, string>();
      for (const row of (itemRes.data ?? []) as Array<{ qqp_item_id: string | null; qqp_items?: { linha?: string | null } | { linha?: string | null }[] | null }>) {
        const joined = Array.isArray(row.qqp_items) ? row.qqp_items[0] : row.qqp_items;
        const itemId = String(row.qqp_item_id ?? "").trim();
        const linha = String(joined?.linha ?? "").trim();
        if (itemId && linha) linhaByItemId.set(itemId, linha);
      }

      for (const alloc of (allocRes.data ?? []) as Array<{ qqp_item_id: string | null; cost_center_codigo: string | null }>) {
        const itemId = String(alloc.qqp_item_id ?? "").trim();
        const cc = String(alloc.cost_center_codigo ?? "").trim();
        if (!itemId || !cc) continue;
        bump(countsByItem, itemId, cc);
        const linha = linhaByItemId.get(itemId);
        if (linha) bump(countsByLinha, linha.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), cc);
      }
    }

    return {
      ccByItemId: collapse(countsByItem),
      ccByLinha: collapse(countsByLinha),
    };
  });