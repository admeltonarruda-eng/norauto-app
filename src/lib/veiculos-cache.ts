import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Every screen that lists vehicles (frota, manutenção, relatórios, visão geral) — refresh them all after a vehicle change. */
export const CHAVES_VEICULOS = [
  ["frota-veiculos"], ["manut-veiculos"], ["relatorios-frota"], ["visao-geral-sistema"],
] as const;

export function invalidarVeiculos(qc: QueryClient) {
  for (const k of CHAVES_VEICULOS) qc.invalidateQueries({ queryKey: [...k] });
}

/** Hodômetro só sobe, e só pela função do banco `subir_km_veiculo` (recusa saltos acima do limite e marca o lançamento como km suspeito). */
export async function subirKmVeiculo(veiculoId: string, km: number, origem = "abastecimento_manual") {
  const { error } = await supabase.rpc("subir_km_veiculo", { _veiculo: veiculoId, _km: Math.round(km), _origem: origem });
  return error;
}

export { kmMaximoPorVeiculo } from "./hodometro";
