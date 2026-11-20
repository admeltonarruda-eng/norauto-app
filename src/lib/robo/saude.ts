/** Regras de exibição da saúde (verde ≥ 85, amarelo 70–84, vermelho < 70) e ponto cego. */
export type CorSaude = "verde" | "amarelo" | "vermelho" | "sem-dados";
export function corSaude(score: number | null | undefined): CorSaude {
  if (score == null || Number.isNaN(score)) return "sem-dados";
  return score >= 85 ? "verde" : score >= 70 ? "amarelo" : "vermelho";
}
/** Ponto cego de observabilidade: criticidade ≥ 4 e nenhum evento nos últimos 7 dias. */
export const pontoCego = (criticidade: number, eventos7d: number) => criticidade >= 4 && eventos7d === 0;
/** Mesma fórmula do banco (robo_calcular_saude), para conferência. */
export function healthScore(taxaErro: number, p95: number, eventos30d: number, integridade = 1, consistencia = 1) {
  const latencia = 1 - Math.min(p95 / 2000, 1);
  const adocao = Math.min(eventos30d / 100, 1);
  return Math.round(1000 * (0.35 * (1 - taxaErro) + 0.25 * latencia + 0.2 * integridade + 0.1 * adocao + 0.1 * consistencia)) / 10;
}
