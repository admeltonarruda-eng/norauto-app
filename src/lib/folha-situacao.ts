/** Situação de cada linha da folha frente aos comprovantes (browser-safe). Usa o mesmo crédito de pagoPorFuncionario. */
export type SituacaoFolha = "pago" | "valor_diferente" | "sem_comprovante" | "sem_liquido";
export const ROTULO_SITUACAO: Record<SituacaoFolha, string> = {
  pago: "Pago", valor_diferente: "Valor diferente", sem_comprovante: "Sem comprovante", sem_liquido: "Sem líquido a pagar",
};
export function situacaoLinha(liquido: number, pago: number | undefined, temComprovante: boolean): SituacaoFolha {
  if (liquido <= 0 && !temComprovante) return "sem_liquido";
  if (!temComprovante) return "sem_comprovante";
  return Math.abs((pago ?? 0) - liquido) < 0.01 ? "pago" : "valor_diferente";
}
