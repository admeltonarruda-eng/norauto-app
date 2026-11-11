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

/** Maior km por veículo, para gravar uma vez só por veículo numa importação. */
export function kmMaximoPorVeiculo(linhas: { veiculo_id: string | null | undefined; km: number | null | undefined }[]) {
  const m = new Map<string, number>();
  for (const l of linhas) {
    if (!l.veiculo_id || l.km == null || !Number.isFinite(l.km)) continue;
    m.set(l.veiculo_id, Math.max(m.get(l.veiculo_id) ?? 0, l.km));
  }
  return m;
}
