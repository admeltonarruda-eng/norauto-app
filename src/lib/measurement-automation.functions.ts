import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { competenciaDe, medicaoDoCiclo, type MedLike } from "@/lib/auto-measurement";

const ISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const EDITAVEIS = ["rascunho", "enviado_fornecedor", "em_validacao_fiscal"];

/**
 * Lança na medição do mês o valor do boletim (PDF/Excel) lido na conferência, depois que o
 * usuário confirmou os números. Só cria/atualiza medições ainda não validadas e sem itens lançados.
 */
export const applyBmToMeasurement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      reviewId: z.string().uuid(),
      valorBruto: z.number().positive().max(1e10),
      periodoInicio: ISO,
      periodoFim: ISO,
    }).refine((d) => d.periodoInicio <= d.periodoFim, "O início do período deve ser antes do fim").parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role));
    if (!["admin", "gestor", "fiscal", "analista"].some((r) => rs.has(r as never))) {
      throw new Error("Seu perfil não pode lançar valores na medição.");
    }
    const { data: review, error: rErr } = await supabase.from("bm_ai_reviews").select("id,contract_id,file_name").eq("id", data.reviewId).maybeSingle();
    if (rErr || !review) throw new Error("Conferência não encontrada.");

    const { data: meds, error: mErr } = await supabase
      .from("measurements")
      .select("id,status,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,valor_glosa_sla,competencia")
      .eq("contract_id", review.contract_id);
    if (mErr) throw new Error(mErr.message);

    const detalhe = `Importado do boletim "${review.file_name}"`;
    const alvo = medicaoDoCiclo(
      { id: "", periodo_inicio: data.periodoInicio, periodo_fim: data.periodoFim, bmm_previsto: null, bmm_enviado_em: null, measurement_id: null },
      (meds ?? []) as MedLike[],
    ) as (NonNullable<typeof meds>[number]) | null;

    let measurementId: string;
    let criada = false;
    if (alvo) {
      if (!EDITAVEIS.includes(alvo.status)) {
        throw new Error(`A medição ${alvo.competencia} já passou da validação do fiscal (${alvo.status}). Reabra-a pelo fluxo de aprovação para alterar o valor.`);
      }
      const [items, allocs, rides] = await Promise.all([
        supabase.from("measurement_items").select("id", { count: "exact", head: true }).eq("measurement_id", alvo.id),
        supabase.from("allocations").select("id", { count: "exact", head: true }).eq("measurement_id", alvo.id),
        supabase.from("ride_records").select("id", { count: "exact", head: true }).eq("measurement_id", alvo.id),
      ]);
      if ((items.count ?? 0) + (allocs.count ?? 0) + (rides.count ?? 0) > 0) {
        throw new Error(`A medição ${alvo.competencia} já tem itens, rateio ou corridas lançados; o valor vem desses lançamentos. Use a importação detalhada.`);
      }
      const glosa = Number(alvo.valor_glosa) || 0;
      const sla = Number(alvo.valor_glosa_sla) || 0;
      const { error } = await supabase.from("measurements").update({
        valor_bruto: data.valorBruto,
        valor_liquido: Math.round((data.valorBruto - glosa - sla) * 100) / 100,
        origem: "importado",
        origem_detalhe: detalhe,
      }).eq("id", alvo.id);
      if (error) throw new Error(error.message);
      measurementId = alvo.id;
    } else {
      const { data: nova, error } = await supabase.from("measurements").insert({
        contract_id: review.contract_id,
        competencia: competenciaDe(data.periodoFim),
        periodo_inicio: data.periodoInicio,
        periodo_fim: data.periodoFim,
        status: "rascunho",
        valor_bruto: data.valorBruto, valor_glosa: 0, valor_glosa_sla: 0, valor_liquido: data.valorBruto,
        origem: "importado", origem_detalhe: detalhe, created_by: userId,
      }).select("id").single();
      if (error) throw new Error(error.message);
      measurementId = nova.id;
      criada = true;
    }
    await supabase.from("bm_ai_reviews").update({ measurement_id: measurementId }).eq("id", review.id);
    return { measurementId, criada };
  });

/** Executa o robô de medições agora (administradores e gestores). */
export const runMeasurementAutomationNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role));
    if (!rs.has("admin") && !rs.has("gestor")) throw new Error("Somente administradores e gestores podem executar o robô.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runMeasurementAutomation } = await import("@/lib/auto-measurement.server");
    return runMeasurementAutomation(supabaseAdmin);
  });

const bmmItem = z.object({
  data: z.string().max(60), descricao: z.string().max(300), placa: z.string().max(10).nullable(),
  aplicacao: z.string().max(80), quantidade: z.number().finite(), valorUnitario: z.number().finite(), total: z.number().finite(),
});
const bmmSchema = z.object({
  cliente: z.string().max(200), numeroContrato: z.string().max(60), cnpj: z.string().max(30), bmNumero: z.string().max(30),
  mesExecucao: z.string().max(30), periodoInicio: ISO.nullable(), periodoFim: ISO.nullable(),
  valorContrato: z.number().finite().nullable(), bmsAnteriores: z.number().finite().nullable(), medicaoAtual: z.number().finite().nullable(),
  totalRealizado: z.number().finite().nullable(), saldoRealizar: z.number().finite().nullable(), descricaoServico: z.string().max(300),
  itens: z.array(bmmItem).min(1).max(500), totalQuantidade: z.number().finite().nullable(), totalBm: z.number().finite().nullable(),
});

/**
 * Lança na medição aberta o total do BMM Norauto lido do PDF. O servidor refaz a conferência
 * (mesmas regras do navegador), recusa divergências críticas e grava o relatório para auditoria.
 */
export const applyBmmPdfToMeasurement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ measurementId: z.string().uuid(), fileName: z.string().min(1).max(255), bmm: bmmSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { conferirBmm, valorDoBmm } = await import("@/lib/norauto-bmm-pdf");
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role as string));
    if (!["admin", "gestor", "fiscal"].some((r) => rs.has(r))) throw new Error("Seu perfil não pode lançar valores na medição.");

    const { data: med, error: mErr } = await supabase
      .from("measurements")
      .select("id,contract_id,status,competencia,periodo_inicio,periodo_fim,valor_glosa,valor_glosa_sla")
      .eq("id", data.measurementId).maybeSingle();
    if (mErr || !med) throw new Error("Medição não encontrada.");
    if (!EDITAVEIS.includes(med.status)) {
      throw new Error(`A medição ${med.competencia} já passou da validação do fiscal. Reabra-a pelo fluxo de aprovação para alterar o valor.`);
    }
    const { data: contrato } = await supabase.from("contracts").select("numero_contrato,cod_sap,cnpj").eq("id", med.contract_id).maybeSingle();
    const [items, allocs, rides] = await Promise.all([
      supabase.from("measurement_items").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
      supabase.from("allocations").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
      supabase.from("ride_records").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
    ]);
    if ((items.count ?? 0) + (allocs.count ?? 0) + (rides.count ?? 0) > 0) {
      throw new Error("Esta medição já tem itens, rateio ou corridas lançados; o valor vem desses lançamentos. Use a planilha detalhada.");
    }

    const achados = conferirBmm(data.bmm, {
      numeroContrato: contrato?.numero_contrato, codSap: contrato?.cod_sap, cnpj: contrato?.cnpj,
      competencia: med.competencia, periodoInicio: med.periodo_inicio, periodoFim: med.periodo_fim,
    });
    const criticas = achados.filter((a) => a.severidade === "critica");
    if (criticas.length) throw new Error(criticas.map((c) => c.mensagem).join(" "));
    const valor = valorDoBmm(data.bmm);
    if (!(valor > 0)) throw new Error("O boletim não tem valor a lançar.");

    const { data: review, error: rErr } = await supabase.from("bm_ai_reviews").insert({
      contract_id: med.contract_id, measurement_id: med.id, file_name: data.fileName, competencia: med.competencia,
      status: achados.some((a) => a.severidade === "alerta") ? "pendente" : "resolvido",
      summary: `BMM ${data.bmm.bmNumero || ""} (PDF) lançado: ${data.bmm.itens.length} linha(s), total R$ ${valor.toFixed(2)}.`,
      extracted: data.bmm as never,
      issues: achados.map((a, i) => ({
        id: `p${i + 1}`, origem: "regra", severidade: a.severidade,
        categoria: a.tipo === "periodo" || a.tipo === "competencia" ? "periodo" : a.tipo === "placa_duplicada" ? "duplicidade" : a.tipo === "cnpj" || a.tipo === "contrato" ? "documento" : "valor",
        titulo: a.mensagem.length > 90 ? `${a.mensagem.slice(0, 87)}…` : a.mensagem,
        detalhe: a.mensagem, esperado: null, encontrado: null, acao: a.acao, responsavel: "fiscal",
        resolvido: a.severidade === "info",
      })) as never,
      ai_model: null, created_by: userId,
    }).select("id").single();
    if (rErr) throw new Error(rErr.message);

    const glosa = Number(med.valor_glosa) || 0;
    const sla = Number(med.valor_glosa_sla) || 0;
    const { error } = await supabase.from("measurements").update({
      valor_bruto: valor,
      valor_liquido: Math.round((valor - glosa - sla) * 100) / 100,
      origem: "importado",
      origem_detalhe: `BMM ${data.bmm.bmNumero || ""} importado do PDF "${data.fileName}"`.replace(/\s+/g, " "),
    }).eq("id", med.id);
    if (error) throw new Error(error.message);
    return { reviewId: review.id, valor, alertas: achados.length };
  });
