import { useFiltrarEmpresa } from "@/hooks/use-empresa-escopo";
import { brlValor } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type VeiculoFrota = {
  id: string; placa: string; modelo: string | null; tipo: string | null; contract_id: string | null; filial_id: string | null;
  km_atual: number; km_atualizado_em: string | null; ativo: boolean; observacoes: string | null;
  valor_compra: number | null; valor_fipe: number | null; data_compra: string | null;
  montadora?: string | null; ano_modelo?: string | null; chassi?: string | null; renavam?: string | null; tag_cliente?: string | null;
};

const PAGE = 1000;
async function todas<T>(build: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Veículos da estrutura escolhida (NRT · LOG · Consolidado). */
export function useFrotaVeiculos() {
  return useFiltrarEmpresa(useFrotaVeiculosTodos(), (v: VeiculoFrota) => v.filial_id);
}
export function useFrotaVeiculosTodos() {
  return useQuery({
    queryKey: ["frota-veiculos"],
    queryFn: () => todas<VeiculoFrota>((a, b) => supabase.from("manut_veiculos")
      .select("id,placa,modelo,tipo,contract_id,filial_id,km_atual,km_atualizado_em,ativo,observacoes,valor_compra,valor_fipe,data_compra,montadora,ano_modelo,chassi,renavam,tag_cliente")
      .order("placa").range(a, b)),
  });
}

/** Valor mensal de referência por contrato: frentes ativas (média mensal, senão valor contratual), senão o contrato. */
export function useMensalContratos() {
  return useQuery({
    queryKey: ["frota-mensal-contratos"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [f, c] = await Promise.all([
        supabase.from("billing_fronts").select("contract_id,valor_mensal_medio,valor_contratual"),
        supabase.from("contracts").select("id,valor_contratual"),
      ]);
      const m = new Map<string, number>();
      for (const r of f.data ?? []) {
        const v = Number(r.valor_mensal_medio ?? r.valor_contratual ?? 0);
        if (r.contract_id && v) m.set(r.contract_id, (m.get(r.contract_id) ?? 0) + v);
      }
      for (const r of c.data ?? []) if (!m.has(r.id) && r.valor_contratual) m.set(r.id, Number(r.valor_contratual));
      return m;
    },
  });
}

export function useFrotaPrevista() {
  return useQuery({
    queryKey: ["frota-prevista"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contrato_frota").select("contract_id,quantidade");
      if (error) throw error;
      return (data ?? []).map((d) => ({ contract_id: d.contract_id as string, quantidade: Number(d.quantidade ?? 0) }));
    },
  });
}

export function useAbastecimentos(desde: string) {
  return useQuery({
    queryKey: ["frota-abastecimentos", desde],
    queryFn: () => todas<{ id: string; veiculo_id: string | null; placa: string; data: string; litros: number; valor_total: number; km: number | null; posto_id: string | null; turno_id: string | null; motorista: string | null; filial_id: string | null; combustivel: string | null; posto: string | null; origem: string; validado_fornecedor_em: string | null; foto_bomba: string | null; foto_hodometro: string | null; foto_cupom: string | null }>(
      (a, b) => supabase.from("frota_abastecimentos").select("id,veiculo_id,placa,data,litros,valor_total,km,posto_id,turno_id,motorista,filial_id,combustivel,posto,origem,validado_fornecedor_em,foto_bomba,foto_hodometro,foto_cupom")
        .gte("data", desde).order("data", { ascending: false }).range(a, b)),
  });
}

export const brl = (n: number | null | undefined) => brlValor(n);
export const num = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
export const hojeISO = () => new Date().toISOString().slice(0, 10);
export const inicioMes = (d = hojeISO()) => d.slice(0, 7) + "-01";
