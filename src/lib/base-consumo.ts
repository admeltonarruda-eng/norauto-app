import { ehCombustivel } from "./fatura-posto";
import { emRevisaoFormato } from "./formato-ambiguo";

/**
 * Base única da gestão de abastecimento (KPIs, médias, ranking, demonstrativos, relatórios):
 * só combustível (diesel, gasolina, etanol, GNV). Arla, aditivos, óleo, filtros e demais itens vendidos
 * à parte ficam fora. Lançamento sem produto informado continua na base (pode ser combustível ainda sem classificação).
 * Conferência de fatura e pagamento do posto NÃO usam esta base — lá o valor de todos os itens é cobrado.
 */
export const contaNaGestao = (combustivel: string | null | undefined) => !combustivel || ehCombustivel(combustivel);

export function soCombustivel<T extends { combustivel: string | null }>(lista: T[]): T[] {
  return lista.filter((a) => contaNaGestao(a.combustivel) && !emRevisao(a));
}

/** Litros/valor com formato ambíguo (ex.: 1.090 lido como 1,09) ficam fora da base até alguém corrigir o lançamento. */
export function emRevisao(a: { combustivel: string | null }): boolean {
  const x = a as { combustivel: string | null; litros?: number | string | null; valor_total?: number | string | null };
  return x.litros !== undefined && x.valor_total !== undefined && emRevisaoFormato({ litros: x.litros, valor_total: x.valor_total, combustivel: x.combustivel });
}
