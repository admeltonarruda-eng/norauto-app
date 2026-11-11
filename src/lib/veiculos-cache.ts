import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Every screen that lists vehicles (frota, manutenção, relatórios, visão geral) — refresh them all after a vehicle change. */
export const CHAVES_VEICULOS = [
  ["frota-veiculos"], ["manut-veiculos"], ["relatorios-frota"], ["visao-geral-sistema"],
] as const;

export function invalidarVeiculos(qc: QueryClient) {
  for (const k of CHAVES_VEICULOS) qc.invalidateQueries({ queryKey: [...k] });
}

/** Hodômetro só sobe: atualiza apenas se o km gravado no banco for menor (seguro mesmo com dados desatualizados na tela). */
export async function subirKmVeiculo(veiculoId: string, km: number) {
  const { error } = await supabase.from("manut_veiculos")
    .update({ km_atual: km, km_atualizado_em: new Date().toISOString().slice(0, 10) })
    .eq("id", veiculoId).lt("km_atual", km);
  return error;
}

export { kmMaximoPorVeiculo } from "./hodometro";
