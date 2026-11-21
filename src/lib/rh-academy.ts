// Regras browser-safe do RH Academy: 9BOX, turnover e % de metas.

/** Nota 1–5 → faixa 1 (baixo), 2 (médio), 3 (alto). */
export function faixa(nota: number): 1 | 2 | 3 {
  if (nota >= 4) return 3;
  if (nota >= 2.5) return 2;
  return 1;
}

export const QUADRANTES: Record<string, string> = {
  "3-3": "Talento", "2-3": "Forte potencial", "1-3": "Enigma",
  "3-2": "Forte desempenho", "2-2": "Mantenedor", "1-2": "Questionável",
  "3-1": "Especialista", "2-1": "Eficaz", "1-1": "Insuficiente",
};

/** Quadrante do 9BOX (desempenho × potencial, notas 1–5). Sem nota → null. */
export function quadrante9Box(desempenho: number | null | undefined, potencial: number | null | undefined) {
  if (desempenho == null || potencial == null || !Number.isFinite(desempenho) || !Number.isFinite(potencial)) return null;
  const d = faixa(desempenho), p = faixa(potencial);
  return { d, p, nome: QUADRANTES[`${d}-${p}`] ?? "" };
}

/** Turnover % = desligamentos ÷ headcount médio × 100. Sem headcount → null ("Sem base"). */
export function turnover(desligamentos: number, headcountMedio: number): number | null {
  if (!headcountMedio || headcountMedio <= 0) return null;
  return Math.round((desligamentos / headcountMedio) * 1000) / 10;
}

/** % atingido da meta; "menor é melhor" inverte. Sem alvo → null. Limite 0–200%. */
export function percentualMeta(realizado: number | null | undefined, alvo: number | null | undefined, menorMelhor = false): number | null {
  if (realizado == null || alvo == null || !Number.isFinite(realizado) || !Number.isFinite(alvo) || alvo === 0) return null;
  const pct = menorMelhor ? (alvo / (realizado || Number.EPSILON)) * 100 : (realizado / alvo) * 100;
  return Math.max(0, Math.min(200, Math.round(pct * 10) / 10));
}

/** Média ponderada das metas atingidas (peso padrão 1). */
export function atingimentoPonderado(itens: { pct: number | null; peso?: number | null }[]): number | null {
  const v = itens.filter((i) => i.pct != null);
  const soma = v.reduce((s, i) => s + (i.peso || 1), 0);
  if (!soma) return null;
  return Math.round((v.reduce((s, i) => s + (i.pct as number) * (i.peso || 1), 0) / soma) * 10) / 10;
}

/** Nível do risco NR-1 = probabilidade × severidade (1–5 cada): ≥20 Crítico, ≥12 Alto, ≥6 Moderado, senão Baixo. */
export function nivelRiscoNr1(probabilidade: number | null | undefined, severidade: number | null | undefined): string | null {
  if (probabilidade == null || severidade == null || !Number.isFinite(probabilidade) || !Number.isFinite(severidade)) return null;
  const score = probabilidade * severidade;
  if (score >= 20) return "Crítico";
  if (score >= 12) return "Alto";
  if (score >= 6) return "Moderado";
  return "Baixo";
}

/** Classificação do desempenho (1–5): ≥4,5 Destaque, ≥4 Acima, ≥3 Dentro, senão Abaixo. Sem nota → null. */
export const CLASSES_DESEMPENHO = ["Destaque", "Acima", "Dentro", "Abaixo"] as const;
export function classificarDesempenho(nota: number | null | undefined): (typeof CLASSES_DESEMPENHO)[number] | null {
  if (nota == null || !Number.isFinite(nota)) return null;
  if (nota >= 4.5) return "Destaque";
  if (nota >= 4) return "Acima";
  if (nota >= 3) return "Dentro";
  return "Abaixo";
}
