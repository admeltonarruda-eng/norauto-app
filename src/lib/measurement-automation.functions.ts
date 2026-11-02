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
