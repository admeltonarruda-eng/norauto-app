import { createServerFn } from "@tanstack/react-start";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";

/* ------------------------------------------------------------------ */
/* logProcessStep                                                      */
/* ------------------------------------------------------------------ */
const LogInput = z.object({
  processName: z.string().min(1).max(200),
  stepName: z.string().min(1).max(200),
  status: z.enum(["success", "failure", "running", "warning"]),
  durationMs: z.number().int().nonnegative().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  errorMessage: z.string().max(4000).optional(),
  contractId: z.string().uuid().optional(),
  measurementId: z.string().uuid().optional(),
});

export const logProcessStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => LogInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("process_logs")
      .insert({
        process_name: data.processName,
        step_name: data.stepName,
        status: data.status,
        duration_ms: data.durationMs ?? null,
        metadata: data.metadata ?? {},
        error_message: data.errorMessage ?? null,
        contract_id: data.contractId ?? null,
        measurement_id: data.measurementId ?? null,
        user_id: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

/* ------------------------------------------------------------------ */
/* submitFeedback                                                      */
/* ------------------------------------------------------------------ */
const FeedbackInput = z.object({
  processLogId: z.string().uuid().optional(),
  anomalyId: z.string().uuid().optional(),
  rating: z.enum(["correct", "incorrect", "partial"]),
  comment: z.string().max(2000).optional(),
  correctedValue: z.record(z.string(), z.any()).optional(),
});

export const submitFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => FeedbackInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("feedback")
      .insert({
        process_log_id: data.processLogId ?? null,
        anomaly_id: data.anomalyId ?? null,
        rating: data.rating,
        comment: data.comment ?? null,
        corrected_value: data.correctedValue ?? null,
        user_id: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

/* ------------------------------------------------------------------ */
/* registerFeedbackLoop                                                */
/* ------------------------------------------------------------------ */
const FeedbackLoopInput = z.object({
  errorPattern: z.string().min(1).max(2000),
  correction: z.string().min(1).max(2000),
  processName: z.string().max(200).optional(),
  context: z.record(z.string(), z.any()).optional(),
  anomalyId: z.string().uuid().optional(),
  feedbackId: z.string().uuid().optional(),
});

export const registerFeedbackLoop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => FeedbackLoopInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: row, error } = await supabase
      .from("feedback_loop")
      .insert({
        error_pattern: data.errorPattern,
        correction: data.correction,
        process_name: data.processName ?? null,
        context: data.context ?? {},
        anomaly_id: data.anomalyId ?? null,
        feedback_id: data.feedbackId ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

/* ------------------------------------------------------------------ */
/* resolveAnomaly                                                      */
/* ------------------------------------------------------------------ */
export const resolveAnomaly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ anomalyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("anomalies")
      .update({ resolved: true, resolved_at: new Date().toISOString(), resolved_by: userId })
      .eq("id", data.anomalyId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* detectAnomaly — Few-Shot dinâmico com feedback_loop                 */
/* ------------------------------------------------------------------ */
const DetectInput = z.object({
  processName: z.string().optional(),
  windowHours: z.number().int().min(1).max(720).default(24),
});

export const detectAnomaly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DetectInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const since = new Date(Date.now() - data.windowHours * 3600 * 1000).toISOString();

    // 1. Recent logs (errors prioritized)
    let logsQuery = supabase
      .from("process_logs")
      .select("id,process_name,step_name,status,duration_ms,error_message,metadata,created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200);
    if (data.processName) logsQuery = logsQuery.eq("process_name", data.processName);
    const { data: logs, error: logsErr } = await logsQuery;
    if (logsErr) throw new Error(logsErr.message);

    const failureLogs = (logs ?? []).filter((l) => l.status === "failure" || l.status === "warning");
    if (failureLogs.length === 0) {
      return { ok: true, anomaliesCreated: 0, message: "Nenhuma falha recente para analisar." };
    }

    // 2. Knowledge base (feedback_loop) — Few-Shot examples
    const { data: kb } = await supabase
      .from("feedback_loop")
      .select("error_pattern,correction,process_name,context")
      .order("created_at", { ascending: false })
      .limit(20);

    const fewShots = (kb ?? [])
      .map(
        (k, i) =>
          `Exemplo ${i + 1}:\nProcesso: ${k.process_name ?? "—"}\nErro identificado: ${k.error_pattern}\nCorreção aplicada: ${k.correction}`,
      )
      .join("\n\n");

    const logsBlock = failureLogs
      .slice(0, 50)
      .map(
        (l) =>
          `- [${l.created_at}] ${l.process_name} → ${l.step_name} [${l.status}] ${l.error_message ?? ""}`,
      )
      .join("\n");

    // 3. Call Lovable AI
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY ausente");
    const gateway = createLovableAiGatewayProvider(apiKey);

    const Schema = z.object({
      anomalies: z
        .array(
          z.object({
            processName: z.string(),
            severity: z.enum(["low", "medium", "high", "critical"]),
            description: z.string(),
            rootCause: z.string(),
            suggestedAction: z.string(),
          }),
        )
        .max(10),
    });

    const systemPrompt = `Você é um analista de operações que detecta gargalos, prevê falhas e sugere ações corretivas em um sistema de gestão de medições de contratos de transporte. Analise os logs de falha e proponha anomalias acionáveis.

${fewShots ? `Base de conhecimento (correções aplicadas anteriormente):\n${fewShots}\n` : ""}
Considere essas correções passadas ao gerar diagnósticos — evite sugerir o que já foi corrigido e refine baseado em padrões.`;

    let parsed: z.infer<typeof Schema>;
    try {
      const { output } = await generateText({
        model: gateway("google/gemini-3-flash-preview"),
        system: systemPrompt,
        output: Output.object({ schema: Schema }),
        prompt: `Logs recentes de falha (últimas ${data.windowHours}h):\n${logsBlock}\n\nIdentifique até 5 anomalias relevantes, agrupando ocorrências similares.`,
      });
      parsed = output;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429")) throw new Error("Rate limit da IA atingido. Tente novamente em instantes.");
      if (msg.includes("402")) throw new Error("Créditos de IA esgotados. Adicione créditos em Configurações.");
      throw new Error(`Falha ao chamar IA: ${msg}`);
    }

    // 4. Persist anomalies
    if (parsed.anomalies.length === 0) {
      return { ok: true, anomaliesCreated: 0, message: "IA não identificou anomalias." };
    }

    const relatedIds = failureLogs.slice(0, 50).map((l) => l.id);
    const rows = parsed.anomalies.map((a) => ({
      process_name: a.processName,
      severity: a.severity,
      description: a.description,
      root_cause: a.rootCause,
      suggested_action: a.suggestedAction,
      ai_diagnosis: JSON.parse(JSON.stringify(a)),
      related_logs: relatedIds,
    }));

    const { error: insErr } = await supabase.from("anomalies").insert(rows as never);
    if (insErr) throw new Error(insErr.message);

    return { ok: true, anomaliesCreated: rows.length };
  });

/* ------------------------------------------------------------------ */
/* validateMeasurementWithAI                                           */
/* Analisa linhas de uma medição vs histórico do contrato e sinaliza   */
/* itens suspeitos (preço/quantidade fora da curva, glosa alta, etc).  */
/* ------------------------------------------------------------------ */
const ValidateMeasInput = z.object({
  measurementId: z.string().uuid(),
});

export const validateMeasurementWithAI = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ValidateMeasInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "medicoes", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    const { supabase } = context;
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY ausente no servidor");

    // 1) carrega a medição alvo + itens
    const { data: meas, error: mErr } = await supabase
      .from("measurements")
      .select("id,contract_id,competencia,valor_bruto,valor_glosa,valor_glosa_sla")
      .eq("id", data.measurementId)
      .maybeSingle();
    if (mErr || !meas) throw new Error("Medição não encontrada");

    const { data: items } = await supabase
      .from("measurement_items")
      .select("id,qqp_item_id,quantidade,valor,valor_glosa,qqp_items(linha,descricao,unidade)")
      .eq("measurement_id", data.measurementId);

    if (!items || items.length === 0) {
      return { flags: [], summary: "Sem linhas para analisar." };
    }

    // 2) carrega histórico do mesmo contrato (medições aprovadas anteriores)
    const { data: priorMeas } = await supabase
      .from("measurements")
      .select("id")
      .eq("contract_id", meas.contract_id)
      .neq("id", meas.id)
      .eq("status", "aprovado")
      .order("periodo_fim", { ascending: false })
      .limit(6);

    const priorIds = (priorMeas ?? []).map((p) => p.id);
    const { data: priorItems } = priorIds.length
      ? await supabase
          .from("measurement_items")
          .select("qqp_item_id,quantidade,valor")
          .in("measurement_id", priorIds)
      : { data: [] as any[] };

    // baseline por qqp_item
    const baseline = new Map<string, { qtdAvg: number; valAvg: number; n: number }>();
    for (const it of priorItems ?? []) {
      if (!it.qqp_item_id) continue;
      const k = it.qqp_item_id;
      const cur = baseline.get(k) ?? { qtdAvg: 0, valAvg: 0, n: 0 };
      cur.qtdAvg = (cur.qtdAvg * cur.n + Number(it.quantidade ?? 0)) / (cur.n + 1);
      cur.valAvg = (cur.valAvg * cur.n + Number(it.valor ?? 0)) / (cur.n + 1);
      cur.n += 1;
      baseline.set(k, cur);
    }

    // 3) monta payload compacto para a IA
    const lines = items.map((it: any) => {
      const b = it.qqp_item_id ? baseline.get(it.qqp_item_id) : undefined;
      return {
        id: it.id,
        linha: it.qqp_items?.linha ?? null,
        descricao: it.qqp_items?.descricao?.slice(0, 80) ?? null,
        unidade: it.qqp_items?.unidade ?? null,
        qtd: Number(it.quantidade ?? 0),
        valor: Number(it.valor ?? 0),
        glosa: Number(it.valor_glosa ?? 0),
        baseline_qtd: b?.qtdAvg ?? null,
        baseline_valor: b?.valAvg ?? null,
        baseline_n: b?.n ?? 0,
      };
    });

    const gateway = createLovableAiGatewayProvider(apiKey);
    const { output } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      output: Output.object({
        schema: z.object({
          summary: z.string(),
          flags: z.array(
            z.object({
              itemId: z.string(),
              severity: z.enum(["info", "warning", "critical"]),
              kind: z.enum([
                "preco_fora_curva",
                "quantidade_atipica",
                "glosa_alta",
                "valor_zero",
                "duplicidade_potencial",
                "outro",
              ]),
              reason: z.string(),
            }),
          ),
        }),
      }),
      system:
        "Você é auditor de medições de contratos de transporte/serviços. Analise as linhas e sinalize apenas itens realmente atípicos comparando com a baseline histórica fornecida. Seja conservador: só sinalize quando o desvio for material (>30% em preço, >50% em quantidade) ou quando glosa > 20% do valor. Não invente padrões.",
      prompt: JSON.stringify({
        contexto: {
          competencia: meas.competencia,
          total_bruto: meas.valor_bruto,
          total_glosa: meas.valor_glosa,
        },
        linhas: lines.slice(0, 80), // limita prompt
      }),
    });

    return output;
  });
