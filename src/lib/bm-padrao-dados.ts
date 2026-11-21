import { supabase } from "@/integrations/supabase/client";
import type { BmLayout, DadosBm } from "./bm-padrao";

/** Lê do banco tudo que o padrão de BM precisa para uma medição (respeita RLS do usuário). */
export async function carregarDadosBm(measurementId: string, padrao: { id: string; versao: string; layout: unknown }): Promise<DadosBm> {
  const { data: med, error } = await supabase.from("measurements").select("contract_id,competencia,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido").eq("id", measurementId).single();
  if (error || !med) throw new Error("Medição não encontrada ou sem acesso.");
  const { data: ct, error: e2 } = await supabase.from("contracts").select("numero_contrato,cod_sap,contratada,cnpj,valor_contratual,empresa_norauto,filial_id").eq("id", med.contract_id).single();
  if (e2 || !ct) throw new Error("Contrato não encontrado ou sem acesso.");
  const [fil, itens, ant] = await Promise.all([
    ct.filial_id ? supabase.from("filiais").select("razao_social,nome,cnpj").eq("id", ct.filial_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("measurement_items").select("quantidade,valor,valor_glosa,qqp_items(descricao,unidade)").eq("measurement_id", measurementId),
    supabase.from("measurements").select("valor_liquido").eq("contract_id", med.contract_id).lt("periodo_fim", med.periodo_fim).neq("status", "rascunho").neq("status", "rejeitado"),
  ]);
  return {
    padrao: { id: padrao.id, versao: padrao.versao, layout: (padrao.layout ?? {}) as BmLayout },
    filial: (fil.data as DadosBm["filial"]) ?? null, empresaNorauto: ct.empresa_norauto ?? null,
    contrato: { numero_contrato: ct.numero_contrato, cod_sap: ct.cod_sap, contratada: ct.contratada, cnpj: ct.cnpj, valor_contratual: ct.valor_contratual as number | null },
    medicao: med as DadosBm["medicao"],
    itens: ((itens.data ?? []) as { quantidade: number; valor: number; valor_glosa: number; qqp_items: { descricao: string; unidade: string } | null }[])
      .map((i) => ({ descricao: i.qqp_items?.descricao ?? "Item", unidade: i.qqp_items?.unidade ?? "—", quantidade: i.quantidade, valor: i.valor, valor_glosa: i.valor_glosa })),
    anteriores: (ant.data ?? []) as { valor_liquido: number }[],
    geradoEm: new Date().toISOString(),
  };
}
