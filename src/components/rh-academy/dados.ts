import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type TabelaRh = "rh_nr1" | "rh_vagas" | "rh_candidatos" | "rh_cargos" | "rh_pesquisas" | "rh_entrevistas" | "rh_avaliacoes" | "rh_desligamentos" | "rh_metas" | "rh_pdi";

export type RegistroRh = {
  id: string; filial_id: string | null; colaborador_id: string | null; titulo: string; status: string;
  data: string | null; dados: Record<string, unknown>; created_at: string; updated_at: string;
};

// Tabelas novas: o cliente tipado aceita o nome por string.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tabela = (t: TabelaRh) => (supabase as any).from(t);

export function useRegistrosRh(t: TabelaRh) {
  return useQuery({
    queryKey: ["rh-academy", t],
    queryFn: async () => {
      const { data, error } = await tabela(t).select("*").order("created_at", { ascending: false }).limit(5000);
      if (error) throw error;
      return (data ?? []) as RegistroRh[];
    },
  });
}

export function useColaboradoresRh() {
  return useQuery({
    queryKey: ["rh-academy-colabs"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("id,nome,funcao,filial_id,ativo").order("nome").limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
