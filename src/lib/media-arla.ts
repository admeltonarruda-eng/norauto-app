// Média do Arla independente da média do combustível (browser-safe, testado).
// km/L de Arla = km rodados no período ÷ litros de Arla no período; sem Arla ou sem km, "—" (null).
import { categoriaProduto } from "./fatura-posto";

export const ehArla = (produto: string | null | undefined) => !!produto && categoriaProduto(produto) === "ARLA";

export function kmPorLitroArla(km: number | null | undefined, litrosArla: number): number | null {
  return km != null && km > 0 && litrosArla > 0 ? km / litrosArla : null;
}
