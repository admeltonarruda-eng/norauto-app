import { createServerFn } from "@tanstack/react-start";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";

/** Mapeia número do mês 1..12 ao sufixo das colunas valor_/qtd_ na tabela budget_lines. */
const MONTH_SUFFIX = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
] as const;

/* ------------------------------------------------------------------ */
/* recomputeBudgetActuals — agrega medições aprovadas em budget_actuals */
/* ------------------------------------------------------------------ */
const RecomputeInput = z.object({ budgetId: z.string().uuid() });

export const recomputeBudgetActuals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RecomputeInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: budget, error: bErr } = await supabase
      .from("budgets")
      .select("id, contract_id, year")
      .eq("id", data.budgetId)
      .single();
    if (bErr || !budget) throw new Error(bErr?.message ?? "Orçamento não encontrado");

    // 1) Limpa realizados originados de medição (preserva manual/ajuste)
    const { error: delErr } = await supabase
      .from("budget_actuals")
      .delete()
      .eq("budget_id", budget.id)
      .eq("origem", "medicao");
    if (delErr) throw new Error(delErr.message);

    // 2) Busca medições aprovadas do contrato no ano
    const { data: measurements, error: mErr } = await supabase
      .from("measurements")
      .select("id, periodo_inicio, periodo_fim, status")
      .eq("contract_id", budget.contract_id)
      .eq("status", "aprovado");
    if (mErr) throw new Error(mErr.message);

    const targets = (measurements ?? []).filter((m) => {
      const d = m.periodo_fim ?? m.periodo_inicio;
      if (!d) return false;
      return new Date(d).getUTCFullYear() === budget.year;
    });

    if (targets.length === 0) return { inserted: 0 };

    // 3) Para cada medição, agrupa allocations por (cost_center_codigo × classe via qqp.conta_contabil) → soma
    type Agg = {
      month: number; cc_code: string | null; cc_id: string | null;
      classe: string | null; valor: number; measurementId: string;
    };
    const aggregates = new Map<string, Agg>();

    for (const m of targets) {
      const d = m.periodo_fim ?? m.periodo_inicio;
      const month = new Date(d!).getUTCMonth() + 1;

      const { data: allocs, error: aErr } = await supabase
        .from("allocations")
        .select("subtotal, cost_center_codigo, qqp_item_id")
        .eq("measurement_id", m.id);
      if (aErr) continue;

      const qqpIds = [...new Set((allocs ?? []).map((a) => a.qqp_item_id).filter(Boolean))] as string[];
      const ccCodes = [...new Set((allocs ?? []).map((a) => a.cost_center_codigo).filter(Boolean))] as string[];

      const [qqpMap, ccMap] = await Promise.all([
        qqpIds.length
          ? supabase.from("qqp_items").select("id, conta_contabil").in("id", qqpIds).then((r) =>
              new Map((r.data ?? []).map((q) => [q.id, (q.conta_contabil ?? null) as string | null])))
          : Promise.resolve(new Map<string, string | null>()),
        ccCodes.length
          ? supabase.from("cost_centers").select("id, codigo").in("codigo", ccCodes).then((r) =>
              new Map((r.data ?? []).map((c) => [c.codigo as string, c.id as string])))
          : Promise.resolve(new Map<string, string>()),
      ]);

      for (const a of allocs ?? []) {
        const classe = (a.qqp_item_id ? qqpMap.get(a.qqp_item_id) : null) ?? null;
        const ccId = a.cost_center_codigo ? ccMap.get(a.cost_center_codigo) ?? null : null;
        const key = `${month}|${a.cost_center_codigo ?? ""}|${classe ?? ""}`;
        const prev = aggregates.get(key);
        const valor = Number(a.subtotal ?? 0);
        if (prev) prev.valor += valor;
        else aggregates.set(key, {
          month, cc_code: a.cost_center_codigo, cc_id: ccId, classe,
          valor, measurementId: m.id,
        });
      }
    }

    if (aggregates.size === 0) return { inserted: 0 };

    const rows = [...aggregates.values()].map((a) => ({
      budget_id: budget.id,
      contract_id: budget.contract_id,
      cost_center_id: a.cc_id,
      cost_center_code: a.cc_code,
      classe_custo_codigo: a.classe,
      year: budget.year,
      month: a.month,
      valor_realizado: Math.round(a.valor * 1000) / 1000,
      origem: "medicao" as const,
      measurement_id: a.measurementId,
    }));

    const { error: insErr } = await supabase.from("budget_actuals").insert(rows);
    if (insErr) throw new Error(insErr.message);

    return { inserted: rows.length };
  });

/* ------------------------------------------------------------------ */
/* addManualActual — lançamento/ajuste manual de realizado            */
/* ------------------------------------------------------------------ */
const ManualInput = z.object({
  budgetId: z.string().uuid(),
  costCenterCode: z.string().nullable().optional(),
  costCenterId: z.string().uuid().nullable().optional(),
  classeCustoCodigo: z.string().nullable().optional(),
  month: z.number().int().min(1).max(12),
  valor: z.number(),
  origem: z.enum(["manual", "ajuste"]),
  notes: z.string().max(1000).optional(),
});

export const addManualActual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ManualInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: b, error: bErr } = await supabase
      .from("budgets").select("contract_id, year").eq("id", data.budgetId).single();
    if (bErr || !b) throw new Error(bErr?.message ?? "Orçamento não encontrado");

    const { error } = await supabase.from("budget_actuals").insert({
      budget_id: data.budgetId,
      contract_id: b.contract_id,
      cost_center_id: data.costCenterId ?? null,
      cost_center_code: data.costCenterCode ?? null,
      classe_custo_codigo: data.classeCustoCodigo ?? null,
      year: b.year,
      month: data.month,
      valor_realizado: Math.round(data.valor * 1000) / 1000,
      origem: data.origem,
      notes: data.notes ?? null,
      created_by: userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* closeBudgetPeriod — fecha o mês com aderência e comentário          */
/* ------------------------------------------------------------------ */
const CloseInput = z.object({
  budgetId: z.string().uuid(),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  status: z.enum(["aberto", "revisao", "fechado"]),
  comentario: z.string().max(2000).optional(),
});

export const closeBudgetPeriod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CloseInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Calcula aderência do mês via view
    const { data: vw, error: vErr } = await supabase
      .from("v_budget_vs_actual")
      .select("orcado, realizado, desvio")
      .eq("budget_id", data.budgetId)
      .eq("year", data.year)
      .eq("month", data.month);
    if (vErr) throw new Error(vErr.message);

    const orc = (vw ?? []).reduce((s, r) => s + Number(r.orcado ?? 0), 0);
    const real = (vw ?? []).reduce((s, r) => s + Number(r.realizado ?? 0), 0);
    const desvio = real - orc;
    const aderencia = orc > 0 ? Math.round((real / orc) * 10000) / 100 : null;

    const payload: any = {
      budget_id: data.budgetId,
      year: data.year,
      month: data.month,
      status: data.status,
      desvio_total: Math.round(desvio * 1000) / 1000,
      aderencia_pct: aderencia,
      comentario: data.comentario ?? null,
    };
    if (data.status === "fechado") {
      payload.closed_by = userId;
      payload.closed_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from("budget_period_closures")
      .upsert(payload, { onConflict: "budget_id,year,month" });
    if (error) throw new Error(error.message);

    return { ok: true, aderencia, desvio };
  });

/* ------------------------------------------------------------------ */
/* generateNextYearBudget — projeção IA do próximo ano                */
/* ------------------------------------------------------------------ */
const GenInput = z.object({
  sourceBudgetId: z.string().uuid(),
  targetYear: z.number().int().min(2024).max(2050),
  inflacaoPct: z.number().min(-50).max(100).default(4.5),
  crescimentoPct: z.number().min(-50).max(100).default(0),
  observacoes: z.string().max(2000).optional(),
});

const ProjectionSchema = z.object({
  target_year: z.number(),
  rationale: z.string(),
  premissas: z.object({
    inflacao_aplicada_pct: z.number(),
    crescimento_aplicado_pct: z.number(),
    fatores_adicionais: z.array(z.string()).optional(),
  }),
  lines: z.array(z.object({
    cost_center_code: z.string(),
    classe_custo_codigo: z.string(),
    descricao_linha: z.string().optional(),
    valor_unitario_brl: z.number(),
    qtd_mensal: z.number(),
    valor_anual: z.number(),
    justificativa: z.string(),
  })),
});

export const generateNextYearBudget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => GenInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY ausente — configure Lovable Cloud / AI Gateway.");

    const { data: budget, error: bErr } = await supabase
      .from("budgets")
      .select("id, contract_id, year, name, exchange_eur_brl")
      .eq("id", data.sourceBudgetId).single();
    if (bErr || !budget) throw new Error(bErr?.message ?? "Orçamento de origem não encontrado");

    // Histórico: linhas do BP atual agregadas por CC × classe
    const { data: lines } = await supabase
      .from("budget_lines")
      .select("cost_center_code, classe_custo_codigo, descricao_linha, valor_unitario_brl, qtd_fy, valor_fy")
      .eq("budget_id", budget.id);

    // Realizado agregado
    const { data: realized } = await supabase
      .from("v_budget_vs_actual")
      .select("cost_center_code, classe_custo_codigo, orcado, realizado")
      .eq("budget_id", budget.id);

    type Agg = { cc: string; classe: string; desc?: string; vu: number; qtd: number; orc: number; real: number };
    const agg = new Map<string, Agg>();
    for (const l of lines ?? []) {
      const k = `${l.cost_center_code}|${l.classe_custo_codigo}`;
      const cur = agg.get(k) ?? { cc: l.cost_center_code ?? "", classe: l.classe_custo_codigo ?? "", desc: l.descricao_linha ?? "", vu: 0, qtd: 0, orc: 0, real: 0 };
      cur.vu = Math.max(cur.vu, Number(l.valor_unitario_brl ?? 0));
      cur.qtd += Number(l.qtd_fy ?? 0);
      cur.orc += Number(l.valor_fy ?? 0);
      agg.set(k, cur);
    }
    for (const r of realized ?? []) {
      const k = `${r.cost_center_code}|${r.classe_custo_codigo}`;
      const cur = agg.get(k);
      if (cur) cur.real += Number(r.realizado ?? 0);
    }

    const historicoCompact = [...agg.values()].slice(0, 200).map((a) => ({
      cc: a.cc, classe: a.classe, descricao: a.desc,
      valor_unitario_brl: a.vu, qtd_anual: a.qtd,
      orcado_anual: Math.round(a.orc), realizado_anual: Math.round(a.real),
      aderencia_pct: a.orc > 0 ? Math.round((a.real / a.orc) * 100) : null,
    }));

    const gateway = createLovableAiGatewayProvider(apiKey);
    const prompt = `Você é um analista financeiro especializado em orçamentos OpEx de contratos de mineração.

Tarefa: gerar o **BP ${data.targetYear}** com base no BP ${budget.year} e no realizado.

Premissas obrigatórias:
- Inflação anual: ${data.inflacaoPct}%
- Crescimento (frota/atividade): ${data.crescimentoPct}%
- Observações do usuário: ${data.observacoes ?? "(nenhuma)"}

Heurísticas:
1. Ajuste valor unitário pelo inflator.
2. Se aderência (realizado/orçado) for > 110%, considere aumentar quantidade (provável subestimação).
3. Se < 80%, reduza quantidade (provável superestimação).
4. Mantenha CC × classe inalterados — só ajuste preço e quantidade.
5. Para itens sem realizado, mantenha quantidade e ajuste só pelo inflator.

Histórico (BP ${budget.year} + realizado):
${JSON.stringify(historicoCompact, null, 2)}

Retorne projeção estruturada conforme schema.`;

    const { output } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      prompt,
      output: Output.object({ schema: ProjectionSchema }),
    });

    const { data: proj, error: pErr } = await supabase
      .from("budget_projections")
      .insert({
        source_budget_id: budget.id,
        contract_id: budget.contract_id,
        target_year: data.targetYear,
        status: "draft",
        ai_model: "google/gemini-3-flash-preview",
        ai_rationale: { rationale: output.rationale, premissas: output.premissas } as any,
        parameters: { inflacaoPct: data.inflacaoPct, crescimentoPct: data.crescimentoPct, observacoes: data.observacoes } as any,
        lines: output.lines as any,
        generated_by: userId,
      })
      .select("id")
      .single();
    if (pErr) throw new Error(pErr.message);

    return { id: proj.id, linesCount: output.lines.length, rationale: output.rationale };
  });

/* ------------------------------------------------------------------ */
/* approveProjection — promove projeção a budget ativo                 */
/* ------------------------------------------------------------------ */
const ApproveInput = z.object({
  projectionId: z.string().uuid(),
  name: z.string().min(1).max(200),
});

export const approveProjection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ApproveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: proj, error: pErr } = await supabase
      .from("budget_projections")
      .select("id, contract_id, target_year, lines, source_budget_id, exchange_eur_brl:source_budget_id")
      .eq("id", data.projectionId)
      .single();
    if (pErr || !proj) throw new Error(pErr?.message ?? "Projeção não encontrada");

    const { data: src } = await supabase
      .from("budgets")
      .select("exchange_eur_brl, exchange_eur_usd")
      .eq("id", proj.source_budget_id)
      .single();

    const { data: newBudget, error: bErr } = await supabase
      .from("budgets")
      .insert({
        contract_id: proj.contract_id,
        year: proj.target_year,
        name: data.name,
        status: "draft",
        exchange_eur_brl: src?.exchange_eur_brl ?? null,
        exchange_eur_usd: src?.exchange_eur_usd ?? null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (bErr || !newBudget) throw new Error(bErr?.message ?? "Falha ao criar orçamento");

    const projLines = (proj.lines as any[]) ?? [];
    if (projLines.length > 0) {
      const rows = projLines.map((l, idx) => {
        const qtdMensal = Math.round(Number(l.qtd_mensal ?? 0) * 1000) / 1000;
        const vu = Math.round(Number(l.valor_unitario_brl ?? 0) * 1000) / 1000;
        const valorMes = Math.round(qtdMensal * vu * 1000) / 1000;
        const monthly: Record<string, number> = {};
        for (const s of MONTH_SUFFIX) {
          monthly[`qtd_${s}`] = qtdMensal;
          monthly[`valor_${s}`] = valorMes;
        }
        return {
          budget_id: newBudget.id,
          row_index: idx + 1,
          cost_center_code: l.cost_center_code,
          classe_custo_codigo: l.classe_custo_codigo,
          descricao_linha: l.descricao_linha ?? null,
          valor_unitario_brl: vu,
          valor_unitario: vu,
          moeda: "BRL",
          ...monthly,
          qtd_fy: Math.round(qtdMensal * 12 * 1000) / 1000,
          valor_fy: Math.round(valorMes * 12 * 1000) / 1000,
          origem: "ia",
          raw_row: l as any,
        };
      });
      const { error: lErr } = await supabase.from("budget_lines").insert(rows);
      if (lErr) throw new Error(lErr.message);
    }

    await supabase
      .from("budget_projections")
      .update({
        status: "approved",
        approved_at: new Date().toISOString(),
        approved_budget_id: newBudget.id,
      })
      .eq("id", data.projectionId);

    return { budgetId: newBudget.id };
  });

/* ------------------------------------------------------------------ */
/* importBudgetLines — cria budget + budget_lines em UMA chamada       */
/* ------------------------------------------------------------------ */
/* Decisão arquitetural:                                               */
/* O parser (XLSX → JSON) continua no cliente porque ExcelJS é pesado  */
/* (~700KB) e não vale empurrar para a Worker. Mas a PERSISTÊNCIA      */
/* deve ser uma única chamada autenticada. Anteriormente o cliente     */
/* fazia até N+1 round-trips: 1 batch + N reinserções de fallback      */
/* quando o batch falhava (97 linhas = até 97 RTTs ≈ 5s só latência).  */
/* Agora: 1 RPC, batch único; em caso de falha, o fallback row-by-row  */
/* roda Postgres↔server (sub-ms) e retorna erros estruturados.         */
/* ------------------------------------------------------------------ */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const ImportLineSchema = z.object({
  cost_center_code: z.string().nullable().optional(),
  cost_center_desc: z.string().nullable().optional(),
  gg_descricao: z.string().nullable().optional(),
  ga_descricao: z.string().nullable().optional(),
  grupo_gerencial: z.string().nullable().optional(),
  classe_custo_codigo: z.string().nullable().optional(),
  classe_custo_descricao: z.string().nullable().optional(),
  contrato_sap: z.string().nullable().optional(),
  fornecedor: z.string().nullable().optional(),
  objeto_contrato: z.string().nullable().optional(),
  linha_contrato: z.string().nullable().optional(),
  descricao_linha: z.string().nullable().optional(),
  material_codigo: z.string().nullable().optional(),
  material_descricao: z.string().nullable().optional(),
  descricao_complementar: z.string().nullable().optional(),
  equipamento: z.string().nullable().optional(),
  descricao_equipamento: z.string().nullable().optional(),
  natureza: z.string().nullable().optional(),
  slo: z.string().nullable().optional(),
  paradao_pig: z.string().nullable().optional(),
  ordem_interna: z.string().nullable().optional(),
  supervisao: z.string().nullable().optional(),
  valor_unitario: z.number().default(0),
  moeda: z.string().nullable().optional(),
  valor_unitario_brl: z.number().default(0),
  unidade: z.string().nullable().optional(),
  reajuste_pct: z.number().default(0),
  mes_reajuste: z.string().nullable().optional(),
  prioridade: z.string().nullable().optional(),
  qtds: z.array(z.number()).length(12),
  valores: z.array(z.number()).length(12),
  qtd_fy: z.number(),
  valor_fy: z.number(),
});

const ImportInput = z.object({
  contractId: z.string().uuid(),
  year: z.number().int().min(2020).max(2060),
  name: z.string().min(1).max(200),
  sourceFileName: z.string().nullable().optional(),
  exchangeEurBrl: z.number().nullable().optional(),
  exchangeEurUsd: z.number().nullable().optional(),
  lines: z.array(ImportLineSchema).min(1).max(10_000),
});

export type ImportBudgetError = {
  row: number;
  cc: string | null;
  classe: string | null;
  message: string;
};

export const importBudgetLines = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ImportInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1) Cria o budget. RLS rejeita aqui se o usuário não tiver papel/contrato.
    const { data: budget, error: bErr } = await supabase
      .from("budgets")
      .insert({
        contract_id: data.contractId,
        year: data.year,
        name: data.name,
        status: "active",
        source_file_name: data.sourceFileName ?? null,
        exchange_eur_brl: data.exchangeEurBrl ?? null,
        exchange_eur_usd: data.exchangeEurUsd ?? null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (bErr || !budget) {
      throw new Error(
        bErr?.message ??
          "Falha ao criar orçamento — verifique se você tem papel admin/gestor/analista neste contrato.",
      );
    }

    // 2) Monta as linhas (round3 linha-a-linha, conforme política do projeto).
    const rows = data.lines.map((l, idx) => ({
      budget_id: budget.id,
      row_index: idx + 1,
      cost_center_code: l.cost_center_code ?? null,
      cost_center_desc: l.cost_center_desc ?? null,
      gg_descricao: l.gg_descricao ?? null,
      ga_descricao: l.ga_descricao ?? null,
      grupo_gerencial: l.grupo_gerencial ?? null,
      classe_custo_codigo: l.classe_custo_codigo ?? null,
      classe_custo_descricao: l.classe_custo_descricao ?? null,
      contrato_sap: l.contrato_sap ?? null,
      fornecedor: l.fornecedor ?? null,
      objeto_contrato: l.objeto_contrato ?? null,
      linha_contrato: l.linha_contrato ?? null,
      descricao_linha: l.descricao_linha ?? null,
      material_codigo: l.material_codigo ?? null,
      material_descricao: l.material_descricao ?? null,
      descricao_complementar: l.descricao_complementar ?? null,
      equipamento: l.equipamento ?? null,
      descricao_equipamento: l.descricao_equipamento ?? null,
      natureza: l.natureza ?? null,
      slo: l.slo ?? null,
      paradao_pig: l.paradao_pig ?? null,
      ordem_interna: l.ordem_interna ?? null,
      supervisao: l.supervisao ?? null,
      valor_unitario: round3(l.valor_unitario),
      moeda: l.moeda ?? "BRL",
      valor_unitario_brl: round3(l.valor_unitario_brl),
      unidade: l.unidade ?? null,
      reajuste_pct: round3(l.reajuste_pct),
      mes_reajuste: l.mes_reajuste ?? null,
      prioridade: l.prioridade ?? null,
      qtd_jan: round3(l.qtds[0]), qtd_fev: round3(l.qtds[1]), qtd_mar: round3(l.qtds[2]),
      qtd_abr: round3(l.qtds[3]), qtd_mai: round3(l.qtds[4]), qtd_jun: round3(l.qtds[5]),
      qtd_jul: round3(l.qtds[6]), qtd_ago: round3(l.qtds[7]), qtd_set: round3(l.qtds[8]),
      qtd_out: round3(l.qtds[9]), qtd_nov: round3(l.qtds[10]), qtd_dez: round3(l.qtds[11]),
      qtd_fy: round3(l.qtd_fy),
      valor_jan: round3(l.valores[0]), valor_fev: round3(l.valores[1]), valor_mar: round3(l.valores[2]),
      valor_abr: round3(l.valores[3]), valor_mai: round3(l.valores[4]), valor_jun: round3(l.valores[5]),
      valor_jul: round3(l.valores[6]), valor_ago: round3(l.valores[7]), valor_set: round3(l.valores[8]),
      valor_out: round3(l.valores[9]), valor_nov: round3(l.valores[10]), valor_dez: round3(l.valores[11]),
      valor_fy: round3(l.valor_fy),
      origem: "importado" as const,
    }));

    // 3) Tenta inserir em lotes de 500. Se um lote falhar, refaz row-by-row
    //    DENTRO do server (latência Postgres↔server = sub-ms) e devolve erros estruturados.
    const errors: ImportBudgetError[] = [];
    let inserted = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { error } = await supabase.from("budget_lines").insert(chunk);
      if (!error) {
        inserted += chunk.length;
        continue;
      }
      for (const r of chunk) {
        const { error: rowErr } = await supabase.from("budget_lines").insert(r);
        if (rowErr) {
          errors.push({
            row: r.row_index,
            cc: r.cost_center_code,
            classe: r.classe_custo_codigo,
            message: rowErr.message,
          });
        } else {
          inserted++;
        }
      }
    }

    return {
      budgetId: budget.id,
      inserted,
      total: rows.length,
      errors,
    };
  });
