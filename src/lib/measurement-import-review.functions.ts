import { createOpenAI } from "@ai-sdk/openai";
import { createServerFn } from "@tanstack/react-start";
import { NoObjectGeneratedError, Output, streamText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLovableAiGatewayRunIdFetch } from "@/lib/ai-gateway.server";

const ItemSchema = z.object({
  qqp_item_id: z.string().uuid(),
  quantidade: z.number(),
  valor: z.number(),
});

const AllocationSchema = z.object({
  qqp_item_id: z.string().uuid(),
  cost_center_codigo: z.string(),
  cost_center_descricao: z.string().nullable(),
  conta_contabil: z.string().nullable(),
  quantidade: z.number(),
  quantidade_pos_glosa: z.number(),
  preco_unitario: z.number(),
  subtotal: z.number(),
  observacoes: z.string().nullable(),
});

const ReviewInput = z.object({
  measurementId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  sheetName: z.string().min(1).max(255),
  items: z.array(ItemSchema).min(1).max(10000),
  allocations: z.array(AllocationSchema).min(1).max(20000),
});

const AiIssueSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  kind: z.string(),
  line: z.string().nullable(),
  costCenter: z.string().nullable(),
  reason: z.string(),
  suggestedAction: z.string(),
});

const AiReviewSchema = z.object({
  summary: z.string(),
  issues: z.array(AiIssueSchema),
});

type ReviewIssue = z.infer<typeof AiIssueSchema> & { source: "rule" | "ai" };

const round3 = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;

function gatewayErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("402")) return "Créditos de IA insuficientes. Consulte Planos e créditos nas configurações.";
  if (message.includes("401")) return "A análise por IA não está configurada corretamente.";
  if (message.includes("403")) return message;
  if (message.includes("429")) return "O serviço de IA está temporariamente ocupado. Tente novamente em instantes.";
  return message;
}

export const analyzeMeasurementImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ReviewInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: allowed }, { data: measurement, error: measurementError }] = await Promise.all([
      supabase.rpc("can_fiscal_review_measurement", { _user_id: userId, _measurement_id: data.measurementId }),
      supabase
        .from("measurements")
        .select("id,contract_id,competencia,valor_bruto,contracts(numero_contrato,contratada,rules_override,rule_profile_id)")
        .eq("id", data.measurementId)
        .maybeSingle(),
    ]);
    if (!allowed) throw new Error("Somente o fiscal responsável ou um administrador pode conferir esta planilha.");
    if (measurementError || !measurement) throw new Error("Medição não encontrada.");

    const itemIds = [...new Set(data.items.map((item) => item.qqp_item_id))];
    const [{ data: qqpRows, error: qqpError }, { data: rules }, { data: priorMeasurements }] = await Promise.all([
      supabase
        .from("qqp_items")
        .select("id,linha,descricao,preco_unitario,preco_unitario_aditivo,conta_contabil")
        .eq("contract_id", measurement.contract_id)
        .in("id", itemIds),
      supabase.rpc("get_contract_rules", { _contract: measurement.contract_id }),
      supabase
        .from("measurements")
        .select("id")
        .eq("contract_id", measurement.contract_id)
        .neq("id", measurement.id)
        .eq("status", "aprovado")
        .order("periodo_fim", { ascending: false })
        .limit(6),
    ]);
    if (qqpError) throw new Error(qqpError.message);
    if ((qqpRows ?? []).length !== itemIds.length) throw new Error("A planilha contém linha QQP que não pertence ao contrato.");

    const priorIds = (priorMeasurements ?? []).map((row) => row.id);
    const { data: priorItems } = priorIds.length
      ? await supabase
          .from("measurement_items")
          .select("qqp_item_id,quantidade,valor")
          .in("measurement_id", priorIds)
      : { data: [] as Array<{ qqp_item_id: string; quantidade: number; valor: number }> };

    const qqpById = new Map((qqpRows ?? []).map((row) => [row.id, row]));
    const history = new Map<string, { quantity: number; value: number; count: number }>();
    for (const row of priorItems ?? []) {
      const current = history.get(row.qqp_item_id) ?? { quantity: 0, value: 0, count: 0 };
      current.quantity = round3(current.quantity + Number(row.quantidade ?? 0));
      current.value = round3(current.value + Number(row.valor ?? 0));
      current.count += 1;
      history.set(row.qqp_item_id, current);
    }

    const deterministic: ReviewIssue[] = [];
    for (const allocation of data.allocations) {
      const qqp = qqpById.get(allocation.qqp_item_id);
      if (!qqp) continue;
      const line = qqp.linha;
      if (!allocation.cost_center_codigo.trim()) {
        deterministic.push({ source: "rule", severity: "critical", kind: "centro_custo_ausente", line, costCenter: null, reason: "Centro de Custo obrigatório não informado.", suggestedAction: "Preencha o Centro de Custo na planilha." });
      }
      const expectedPrice = Number(qqp.preco_unitario_aditivo ?? qqp.preco_unitario ?? 0);
      if (Math.abs(round3(allocation.preco_unitario) - round3(expectedPrice)) > 0.001) {
        deterministic.push({ source: "rule", severity: "critical", kind: "preco_divergente", line, costCenter: allocation.cost_center_codigo || null, reason: `Preço importado ${round3(allocation.preco_unitario)} difere do contrato ${round3(expectedPrice)}.`, suggestedAction: "Ajuste o preço conforme a QQP vigente ou atualize formalmente o contrato." });
      }
      const expectedSubtotal = round3(allocation.quantidade * allocation.preco_unitario);
      if (Math.abs(round3(allocation.subtotal) - expectedSubtotal) > 0.001) {
        deterministic.push({ source: "rule", severity: "critical", kind: "subtotal_divergente", line, costCenter: allocation.cost_center_codigo || null, reason: `Subtotal ${round3(allocation.subtotal)} não corresponde a quantidade × preço (${expectedSubtotal}).`, suggestedAction: "Corrija a fórmula ou o valor da linha na planilha." });
      }
      if (qqp.conta_contabil && allocation.conta_contabil && qqp.conta_contabil !== allocation.conta_contabil) {
        deterministic.push({ source: "rule", severity: "warning", kind: "conta_contabil_divergente", line, costCenter: allocation.cost_center_codigo || null, reason: "Conta contábil difere do cadastro da linha QQP.", suggestedAction: "Confirme a conta contábil aplicável ao contrato." });
      }
    }

    const compactLines = data.items.slice(0, 120).map((item) => {
      const qqp = qqpById.get(item.qqp_item_id);
      const previous = history.get(item.qqp_item_id);
      return {
        line: qqp?.linha ?? null,
        description: qqp?.descricao?.slice(0, 100) ?? null,
        quantity: round3(item.quantidade),
        value: round3(item.valor),
        contractPrice: round3(Number(qqp?.preco_unitario_aditivo ?? qqp?.preco_unitario ?? 0)),
        historicalAverageQuantity: previous?.count ? round3(previous.quantity / previous.count) : null,
        historicalAverageValue: previous?.count ? round3(previous.value / previous.count) : null,
        historicalMonths: previous?.count ?? 0,
      };
    });

    const apiKey = process.env['LOVABLE_API_KEY'];
    if (!apiKey) throw new Error("A análise por IA não está configurada corretamente.");
    const runIdFetch = createLovableAiGatewayRunIdFetch();
    const lovable = createOpenAI({
      baseURL: "https://ai.gateway.lovable.dev/v1",
      apiKey,
      headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
      fetch: runIdFetch.fetch,
    });

    let aiResult: z.infer<typeof AiReviewSchema>;
    try {
      const result = streamText({
        model: lovable.responses("openai/gpt-6-astra"),
        output: Output.object({ schema: AiReviewSchema }),
        maxRetries: 0,
        system: "Você audita medições contratuais. Use somente os dados fornecidos. Não invente regras. As divergências objetivas já foram calculadas; complemente apenas com padrões históricos materiais, riscos de duplicidade ou concentração atípica. Seja conservador, direto e escreva em português do Brasil.",
        prompt: JSON.stringify({
          instruction: "Produza um resumo curto e no máximo 12 observações contextuais. Não repita divergências objetivas. Quantidades históricas com variação superior a 50% podem ser sinalizadas quando houver ao menos 2 meses de histórico.",
          measurement: { competencia: measurement.competencia, contract: measurement.contracts },
          contractRules: rules ?? {},
          sourceTotals: {
            items: data.items.length,
            allocations: data.allocations.length,
            total: round3(data.allocations.reduce((sum, row) => round3(sum + row.subtotal), 0)),
          },
          deterministicIssues: deterministic.slice(0, 80),
          lines: compactLines,
        }),
        providerOptions: {
          openai: {
            forceReasoning: true,
            reasoningEffort: "low",
            reasoningSummary: "auto",
            store: false,
            include: ["reasoning.encrypted_content"],
          },
        },
      });
      aiResult = await result.output;
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        throw new Error("A IA não conseguiu estruturar o relatório. Revise a planilha e tente novamente.");
      }
      throw new Error(gatewayErrorMessage(error));
    }

    const aiIssues: ReviewIssue[] = aiResult.issues.slice(0, 12).map((issue) => ({ ...issue, source: "ai" }));
    const sourceTotals = {
      items: data.items.length,
      allocations: data.allocations.length,
      total: round3(data.allocations.reduce((sum, row) => round3(sum + row.subtotal), 0)),
    };
    const { data: review, error: reviewError } = await supabase
      .from("measurement_import_reviews")
      .insert({
        measurement_id: data.measurementId,
        file_name: data.fileName,
        sheet_name: data.sheetName,
        source_totals: sourceTotals,
        deterministic_issues: deterministic,
        ai_summary: aiResult.summary,
        ai_issues: aiIssues,
        parsed_items: data.items,
        parsed_allocations: data.allocations,
        created_by: userId,
      })
      .select("id,created_at")
      .single();
    if (reviewError) throw new Error(reviewError.message);

    return {
      reviewId: review.id,
      createdAt: review.created_at,
      summary: aiResult.summary,
      issues: [...deterministic, ...aiIssues],
      totals: sourceTotals,
    };
  });