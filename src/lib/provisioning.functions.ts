import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"] as const;

const Input = z.object({
  contractId: z.string().uuid().optional(),
  /** Não cria competências anteriores a esta data (ISO yyyy-mm-dd). */
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** "hoje" (padrão): só competências já encerradas; "fim": até o fim do prazo vigente. */
  ate: z.enum(["hoje", "fim"]).optional(),
  /** "zero" (padrão) ou "mensal": preenche o bruto com o valor mensal de referência das frentes ativas. */
  valor: z.enum(["zero", "mensal"]).optional(),
});
const MAX_MESES = 120;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Gera o aprovisionamento (medições em rascunho, valores zerados) de todos os
 * ciclos mensais 16→15 desde o início de cada contrato até a competência atual.
 * Competências já existentes são preservadas (dedupe por periodo_inicio).
 */
export const provisionMeasurements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    let q = supabase.from("contracts").select("id, numero_contrato, contratada, data_inicio, data_vencimento, termino_aditivo_vigente, prazo_indeterminado");
    if (data.contractId) q = q.eq("id", data.contractId);
    const { data: contracts, error: cErr } = await q;
    if (cErr) throw new Error(cErr.message);

    const floor = data.desde ? new Date(`${data.desde}T00:00:00Z`) : null;
    const hoje = new Date();
    const results: { contrato: string; criadas: number; existentes: number; erro?: string }[] = [];
    let totalCriadas = 0;

    const ateFim = data.ate === "fim";
    for (const c of contracts ?? []) {
      const inicio = new Date(`${c.data_inicio}T00:00:00Z`);
      const venc = c.termino_aditivo_vigente && c.termino_aditivo_vigente > c.data_vencimento ? c.termino_aditivo_vigente : c.data_vencimento;
      let fim = new Date(`${venc}T00:00:00Z`);
      if (c.prazo_indeterminado) fim = new Date(Date.UTC(hoje.getUTCFullYear() + 1, hoje.getUTCMonth(), 15));
      const limite = ateFim ? fim : fim < hoje ? fim : hoje;

      let mensal = 0;
      if (data.valor === "mensal") {
        const { data: fronts } = await supabase.from("billing_fronts").select("valor_mensal_medio,valor_contratual").eq("contract_id", c.id).eq("ativo", true);
        mensal = Math.round((fronts ?? []).reduce((s2, f) => s2 + (Number(f.valor_mensal_medio ?? f.valor_contratual ?? 0) || 0), 0) * 100) / 100;
      }
      const start = floor && floor > inicio ? floor : inicio;

      const { data: existing, error: eErr } = await supabase
        .from("measurements")
        .select("periodo_inicio")
        .eq("contract_id", c.id);
      if (eErr) {
        results.push({ contrato: c.numero_contrato, criadas: 0, existentes: 0, erro: eErr.message });
        continue;
      }
      const have = new Set((existing ?? []).map((m) => m.periodo_inicio as string));

      // Primeiro ciclo: dia 16 do mês (ou mês anterior se o contrato começou até dia 15)
      const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 16));
      if (start.getUTCDate() <= 15) cursor.setUTCMonth(cursor.getUTCMonth() - 1);

      const novas: Record<string, unknown>[] = [];
      while (cursor <= limite && novas.length < MAX_MESES) {
        const pInicio = new Date(cursor);
        const pFim = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 15));
        if (pFim <= limite && !have.has(iso(pInicio))) {
          novas.push({
            contract_id: c.id,
            competencia: `${MESES[pFim.getUTCMonth()]}/${pFim.getUTCFullYear()}`,
            periodo_inicio: iso(pInicio),
            periodo_fim: iso(pFim),
            status: "rascunho",
            valor_bruto: mensal,
            valor_glosa: 0,
            valor_glosa_sla: 0,
            valor_liquido: mensal,
            observacoes: mensal > 0
              ? "Aprovisionado com o valor mensal de referência — ajustar ao medido no fechamento."
              : "Aprovisionamento — aguardando inclusão de informações e fechamento.",
            created_by: userId,
          });
        }
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }

      if (novas.length) {
        const { error: iErr } = await supabase.from("measurements").insert(novas as never);
        if (iErr) {
          results.push({ contrato: c.numero_contrato, criadas: 0, existentes: have.size, erro: iErr.message });
          continue;
        }
      }
      totalCriadas += novas.length;
      results.push({ contrato: `${c.numero_contrato} — ${c.contratada}`, criadas: novas.length, existentes: have.size });
    }

    return { totalCriadas, contratos: results.length, results };
  });
