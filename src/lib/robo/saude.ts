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

/** Queda significativa: nota do dia ≥ 15 pontos abaixo da média dos 7 dias anteriores. */
export const QUEDA_SIGNIFICATIVA = 15;
export type LinhaSaude = { feature_id: string; dia: string; health_score: number | null };
export type AlertaSaude = { feature_id: string; dia: string; score: number; media: number | null; motivo: "vermelha" | "queda" };
export function alertasSaude(linhas: LinhaSaude[]): AlertaSaude[] {
  const por = new Map<string, LinhaSaude[]>();
  for (const l of linhas) if (l.health_score != null) por.set(l.feature_id, [...(por.get(l.feature_id) ?? []), l]);
  const out: AlertaSaude[] = [];
  for (const [fid, ls] of por) {
    ls.sort((a, b) => b.dia.localeCompare(a.dia));
    const [atual, ...ant] = ls;
    if (!atual) continue;
    const score = Number(atual.health_score);
    const prev = ant.slice(0, 7).map((x) => Number(x.health_score));
    const media = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
    if (corSaude(score) === "vermelho") out.push({ feature_id: fid, dia: atual.dia, score, media, motivo: "vermelha" });
    else if (media != null && media - score >= QUEDA_SIGNIFICATIVA) out.push({ feature_id: fid, dia: atual.dia, score, media: Math.round(media * 10) / 10, motivo: "queda" });
  }
  return out.sort((a, b) => a.score - b.score);
}
