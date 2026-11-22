import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Linhas do painel (RLS do usuário): todos os abastecimentos do período + última avaliação + decisão humana final. */
export const dadosPainel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ de: dia, ate: dia, filial_id: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    type R = Record<string, unknown>;
    const rows: R[] = [];
    for (let i = 0; i < 30_000; i += 1000) {
      let q = sb.from("vw_rp_abastecimento_avaliacao").select("abastecimento_id,data,filial_id,placa,motorista,posto,combustivel,litros,valor_total,preco_litro,avaliacao_id,score,decisao,achados,preco_referencia,avaliado_em").gte("data", data.de).lte("data", data.ate).order("data").range(i, i + 999);
      if (data.filial_id) q = q.eq("filial_id", data.filial_id);
      const { data: p, error } = await q; if (error) throw new Error(error.message);
      rows.push(...((p ?? []) as R[])); if (!p || p.length < 1000) break;
    }
    const ids = rows.map((r) => r["avaliacao_id"]).filter(Boolean) as string[];
    const fin = new Map<string, { acao: string; em: string }>();
    for (let i = 0; i < ids.length; i += 300) {
      const { data: d, error } = await sb.from("rp_decisoes_humanas").select("avaliacao_id,acao,etapa,created_at").in("avaliacao_id", ids.slice(i, i + 300)).neq("acao", "encaminhar_gestor").order("created_at");
      if (error) throw new Error(error.message);
      for (const x of d ?? []) if (x.etapa !== "primeira") fin.set(x.avaliacao_id as string, { acao: x.acao as string, em: x.created_at as string });
    }
    return JSON.stringify(rows.map((r) => {
      const f = r["avaliacao_id"] ? fin.get(r["avaliacao_id"] as string) : undefined;
      return {
        abastecimento_id: r["abastecimento_id"], data: r["data"], filial_id: r["filial_id"] ?? null, placa: r["placa"], motorista: r["motorista"] ?? null, posto: r["posto"] ?? null, produto: r["combustivel"] ?? null,
        litros: Number(r["litros"]), valor_total: Number(r["valor_total"]), preco_litro: r["preco_litro"] != null ? Number(r["preco_litro"]) : null,
        referencia: (r["preco_referencia"] as { preco?: number } | null)?.preco ?? null, score: r["score"] != null ? Number(r["score"]) : null, decisao: r["decisao"] ?? null,
        avaliado_em: r["avaliado_em"] ?? null, achados: r["achados"] ?? [], decisao_final: f?.acao ?? null, decidido_em: f?.em ?? null,
      };
    }));
  });
