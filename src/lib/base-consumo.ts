import { ehCombustivel } from "./fatura-posto";

/**
 * Base única da gestão de abastecimento (KPIs, médias, ranking, demonstrativos, relatórios):
 * só combustível (diesel, gasolina, etanol, GNV). Arla, aditivos, óleo, filtros e demais itens vendidos
 * à parte ficam fora. Lançamento sem produto informado continua na base (pode ser combustível ainda sem classificação).
 * Conferência de fatura e pagamento do posto NÃO usam esta base — lá o valor de todos os itens é cobrado.
 */
export const contaNaGestao = (combustivel: string | null | undefined) => !combustivel || ehCombustivel(combustivel);

export function soCombustivel<T extends { combustivel: string | null }>(lista: T[]): T[] {
  return lista.filter((a) => contaNaGestao(a.combustivel));
}
