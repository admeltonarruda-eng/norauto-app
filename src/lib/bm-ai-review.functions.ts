import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { conferirBm, localizarMedicao, type BmExtraido, type BmIssue, type MedicaoCtx } from "@/lib/bm-ai-checks";

const MODEL = "openai/gpt-6-astra" as const;

const Input = z.object({
  contractId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
});

const num = { type: ["number", "null"] } as const;
const str = { type: ["string", "null"] } as const;
const SEVERIDADES = ["critica", "alerta", "info"];
const CATEGORIAS = ["valor", "corrida", "periodo", "preco", "quantidade", "duplicidade", "documento", "outro"];
const RESPONSAVEIS = ["fiscal", "fornecedor", "analista", "gestor"];

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["bm", "resumo", "apontamentos"],
  properties: {
    bm: {
      type: "object",
      additionalProperties: false,
      required: ["bm_numero", "contrato_numero", "fornecedor", "competencia", "periodo_inicio", "periodo_fim", "valor_total", "bms_anteriores_informado", "total_realizado_informado", "saldo_informado", "linhas", "corridas_quantidade", "corridas_km_total", "observacoes"],
      properties: {
        bm_numero: str, contrato_numero: str, fornecedor: str,
        competencia: { type: ["string", "null"], description: "Formato MMM/AAAA, ex.: OUT/2026" },
        periodo_inicio: { type: ["string", "null"], description: "AAAA-MM-DD" },
        periodo_fim: { type: ["string", "null"], description: "AAAA-MM-DD" },
        valor_total: num, bms_anteriores_informado: num, total_realizado_informado: num, saldo_informado: num,
        linhas: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["descricao", "linha_qqp", "quantidade", "unidade", "valor_unitario", "valor_total"],
            properties: { descricao: { type: "string" }, linha_qqp: str, quantidade: num, unidade: str, valor_unitario: num, valor_total: num },
          },
        },
        corridas_quantidade: num, corridas_km_total: num,
        observacoes: { type: "array", items: { type: "string" } },
      },
    },
    resumo: { type: "string" },
    apontamentos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severidade", "categoria", "titulo", "detalhe", "esperado", "encontrado", "acao", "responsavel"],
        properties: {
          severidade: { type: "string", enum: SEVERIDADES },
          categoria: { type: "string", enum: CATEGORIAS },
          titulo: { type: "string" }, detalhe: { type: "string" }, esperado: str, encontrado: str, acao: { type: "string" },
          responsavel: { type: "string", enum: RESPONSAVEIS },
        },
      },
    },
  },
} as const;

type AiOut = { bm: BmExtraido; resumo: string; apontamentos: Omit<BmIssue, "id" | "origem" | "resolvido">[] };

function friendlyAiError(error: unknown): string {
  const e = error as { name?: string; message?: string; httpStatus?: number; ids?: unknown };
  console.error("BM AI review failed", e?.name, e?.httpStatus, e?.message, e?.ids);
  switch (e?.name) {
    case "PaymentRequiredError": return "Créditos de IA insuficientes. Recarregue em Planos e créditos para continuar.";
    case "RateLimitError": return "O serviço de IA está ocupado no momento. Aguarde alguns instantes e tente de novo.";
    case "PermissionDeniedError": return `A IA recusou a solicitação: ${e.message ?? ""}`;
    case "ConfigurationError":
    case "AuthenticationError": return "A análise por IA não está configurada. Fale com o administrador.";
    case "TimeoutError":
    case "NetworkError": return "A análise demorou mais que o esperado. Verifique o histórico antes de enviar de novo.";
    default: return "Não foi possível concluir a análise por IA. Tente novamente.";
  }
}

export const analyzeBmWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");

    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const roleSet = new Set((roles ?? []).map((r) => r.role));
    if (!roleSet.has("fiscal") && !roleSet.has("admin") && !roleSet.has("gestor")) {
      throw new Error("Somente fiscais, gestores ou administradores podem enviar boletins para conferência.");
    }

    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .select("id,numero_contrato,contratada,cnpj,objeto,data_inicio,data_vencimento,valor_contratual,termino_aditivo_vigente,prazo_indeterminado,vigencia_meses")
      .eq("id", data.contractId)
      .maybeSingle();
    if (cErr || !contract) throw new Error("Contrato não encontrado ou sem acesso.");

    const [{ data: qqp }, { data: meds }] = await Promise.all([
      supabase.from("qqp_items").select("id,linha,descricao,unidade,preco_unitario,preco_unitario_aditivo,quantidade_contratada,vigencia_competencia").eq("contract_id", contract.id),
      supabase.from("measurements").select("id,competencia,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,status").eq("contract_id", contract.id).order("periodo_inicio"),
    ]);
    const medIds = (meds ?? []).map((m) => m.id);
    const rideCount = new Map<string, number>();
    if (medIds.length) {
      const { data: rides } = await supabase.from("ride_records").select("measurement_id").in("measurement_id", medIds).limit(50000);
      for (const r of rides ?? []) rideCount.set(r.measurement_id, (rideCount.get(r.measurement_id) ?? 0) + 1);
    }
    const medicoes: MedicaoCtx[] = (meds ?? []).map((m) => ({
      id: m.id, competencia: m.competencia, periodo_inicio: m.periodo_inicio, periodo_fim: m.periodo_fim,
      valor_bruto: Number(m.valor_bruto) || 0, status: m.status, corridas: rideCount.get(m.id) ?? 0,
    }));

    const contexto = {
      contrato: { numero: contract.numero_contrato, contratada: contract.contratada, objeto: contract.objeto, vigencia: `${contract.data_inicio} a ${contract.data_vencimento}` },
      qqp: (qqp ?? []).map((q) => ({ linha: q.linha, descricao: q.descricao, unidade: q.unidade, preco: Number(q.preco_unitario), preco_aditivo: q.preco_unitario_aditivo, vigencia: q.vigencia_competencia, qtd_contratada: q.quantidade_contratada })),
      medicoes_anteriores: medicoes.map((m) => ({ competencia: m.competencia, periodo: `${m.periodo_inicio} a ${m.periodo_fim}`, valor_bruto: m.valor_bruto, status: m.status, corridas: m.corridas })),
    };

    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `CONTEXTO DO SISTEMA (contrato, QQP e medições já registradas):\n${JSON.stringify(contexto)}` },
      { type: "input_text", text: `BOLETIM ENVIADO PELO FISCAL — arquivo "${data.fileName}":\n${data.text?.slice(0, 120_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];

    let ai: AiOut;
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você é auditor de medições de contratos de transporte. 1) Extraia fielmente os dados do boletim (BM): números, datas no formato AAAA-MM-DD, competência MMM/AAAA, linhas com quantidade, preço unitário e total, e total de corridas/km quando houver. Use null quando o dado não existir; nunca invente. 2) Compare o BM com o contrato, a QQP e as medições anteriores e aponte apenas divergências e pendências concretas e acionáveis que não sejam meras contas aritméticas (essas o sistema já confere): cobranças fora do objeto, itens sem cobertura na QQP, quantidade de veículos/itens incompatível com o contrato, competência repetida, saltos de corridas, saldo contratual insuficiente, documentação ou assinatura faltante. Cada apontamento deve dizer o que fazer e quem deve agir. No máximo 10 apontamentos. 3) Escreva um resumo de até 3 frases. Português do Brasil.",
        input: [{ role: "user", content }],
        reasoning: { effort: "medium" },
        text: { format: { type: "json_schema", name: "conferencia_bm", strict: true, schema: RESPONSE_SCHEMA as unknown as Record<string, unknown> } },
      });
      const outText = (response.output ?? [])
        .flatMap((item) => (item.type === "message" ? item.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      if (!outText) throw new Error("empty");
      ai = JSON.parse(outText) as AiOut;
    } catch (error) {
      if (error instanceof SyntaxError || (error instanceof Error && error.message === "empty")) {
        throw new Error("A IA não conseguiu ler o boletim. Envie um arquivo mais legível (PDF original ou planilha).");
      }
      throw new Error(friendlyAiError(error));
    }

    // Contexto extra das funções novas: saldo por item/contrato, CNPJ Norauto/cliente, BMs já lançados.
    const medAlvo = localizarMedicao(ai.bm, medicoes);
    const outras = (meds ?? []).filter((m) => m.id !== medAlvo?.id && m.status !== "rejeitado");
    const [itensAnt, fils, revs] = await Promise.all([
      outras.length ? supabase.from("measurement_items").select("qqp_item_id,quantidade,valor").in("measurement_id", outras.map((m) => m.id)).limit(50000) : Promise.resolve({ data: [] as { qqp_item_id: string; quantidade: number; valor: number }[] }),
      supabase.from("filiais").select("cnpj"),
      supabase.from("bm_ai_reviews").select("extracted,measurement_id").eq("contract_id", contract.id).not("measurement_id", "is", null).limit(500),
    ]);
    const usoQqp = new Map<string, { q: number; v: number }>();
    for (const i of itensAnt.data ?? []) { const u = usoQqp.get(i.qqp_item_id) ?? { q: 0, v: 0 }; u.q += Number(i.quantidade) || 0; u.v += Number(i.valor) || 0; usoQqp.set(i.qqp_item_id, u); }
    const qqpTotal = (qqp ?? []).reduce((t, q) => t + (Number(q.preco_unitario) || 0) * (Number(q.quantidade_contratada) || 0), 0);
    const { valorContratado } = await import("@/lib/contract-revenue");
    const vc = contract.data_inicio && contract.data_vencimento ? valorContratado({ id: contract.id, data_inicio: contract.data_inicio, data_vencimento: contract.data_vencimento, termino_aditivo_vigente: contract.termino_aditivo_vigente, prazo_indeterminado: !!contract.prazo_indeterminado, vigencia_meses: contract.vigencia_meses }, qqpTotal, Number(contract.valor_contratual) || 0) : null;
    const compPorMed = new Map((meds ?? []).map((m) => [m.id, m.competencia]));
    const bmsLancados = (revs.data ?? []).flatMap((r) => {
      const n = (r.extracted as { bm_numero?: string | null } | null)?.bm_numero;
      return n && r.measurement_id && r.measurement_id !== medAlvo?.id ? [{ bm: n, competencia: compPorMed.get(r.measurement_id) ?? "" }] : [];
    });
    const cnpjsDoc = [...new Set((data.text ?? "").match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g) ?? [])];

    const { issues: regras, medicao } = conferirBm(ai.bm, {
      valor_contratado: vc && vc.valor > 0 ? vc.valor : null,
      valor_medido_anterior: outras.reduce((t, m) => t + (Number(m.valor_bruto) || 0), 0),
      cnpjs_validos: [...(fils.data ?? []).map((f) => f.cnpj ?? ""), contract.cnpj ?? ""].filter(Boolean),
      cnpjs_documento: cnpjsDoc,
      bms_lancados: bmsLancados,
      numero_contrato: contract.numero_contrato,
      data_inicio: contract.data_inicio,
      data_vencimento: contract.data_vencimento,
      qqp: (qqp ?? []).map((q) => ({ linha: q.linha, descricao: q.descricao, preco_unitario: Number(q.preco_unitario), preco_unitario_aditivo: q.preco_unitario_aditivo == null ? null : Number(q.preco_unitario_aditivo), vigencia_competencia: q.vigencia_competencia, quantidade_contratada: q.quantidade_contratada == null ? null : Number(q.quantidade_contratada), qtd_medida_anterior: usoQqp.get(q.id)?.q ?? 0, valor_medido_anterior: usoQqp.get(q.id)?.v ?? 0 })),
    }, medicoes);

    const iaIssues: BmIssue[] = (ai.apontamentos ?? []).slice(0, 10).map((a, i) => ({ ...a, id: `ia${i + 1}`, origem: "ia", resolvido: false }));
    const issues = [...regras, ...iaIssues];

    const { data: row, error: insErr } = await supabase
      .from("bm_ai_reviews")
      .insert({
        contract_id: contract.id,
        measurement_id: medicao?.id ?? null,
        file_name: data.fileName,
        competencia: ai.bm.competencia ?? medicao?.competencia ?? null,
        status: issues.some((i) => i.severidade !== "info") ? "pendente" : "resolvido",
        summary: ai.resumo,
        extracted: ai.bm as never,
        issues: issues as never,
        ai_model: MODEL,
        created_by: userId,
      })
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);

    return { id: row.id };
  });
