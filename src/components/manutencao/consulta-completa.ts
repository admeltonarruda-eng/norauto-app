import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { comManualEAjustes, type Manual } from "@/lib/manut-manuais";
import type { AjustePlano } from "@/lib/manutencao";
import type { OsRow, VeiculoRow } from "./shared";

export async function consultarOrdensCompletas(): Promise<OsRow[]> {
  return await buscarTodas((de, ate) => supabase.from("manut_os").select("*")
    .order("numero", { ascending: false }).order("id").range(de, ate)) as OsRow[];
}

export async function consultarVeiculosCompletos() {
  // Mesma RLS e mesmos relacionamentos; só disponibiliza após concluir todas as páginas.
  const [vs, ms] = await Promise.all([
    buscarTodas((de, ate) => supabase.from("manut_veiculos").select("*, ajustes:manut_veiculo_planos(plano_codigo,acao,intervalo_km,intervalo_meses,removido_em)").order("placa").order("id").range(de, ate)),
    buscarTodas((de, ate) => supabase.from("manut_manuais").select("id,codigo,nome,modelos,status,substitui_gerais,link_url,arquivo_path").order("id").range(de, ate)),
  ]);
  const manuais = ms as Pick<Manual, "id" | "codigo" | "nome" | "modelos" | "status" | "substitui_gerais" | "link_url" | "arquivo_path">[];
  return (vs as unknown as (VeiculoRow & { ajustes: (AjustePlano & { removido_em: string | null })[] | null })[])
    .map((v) => comManualEAjustes(v, manuais, v.ajustes));
}

/** A filial da O.S. depende do veículo: cache antigo não mascara falha de nenhuma fonte. */
export function estadoOrdensComVeiculos<T>(
  os: { data?: T[]; error: Error | null; isPending: boolean; isLoading: boolean },
  vs: { error: Error | null; isPending: boolean; isLoading: boolean },
) {
  const error = vs.error ?? os.error;
  const isPending = vs.isPending || os.isPending;
  return {
    data: error || isPending ? undefined : os.data,
    error, isError: !!error, isPending, isLoading: vs.isLoading || os.isLoading,
  };
}
