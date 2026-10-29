/** Arredondamento padrão do sistema: 3 casas decimais. */
export const ROUND_DECIMALS = 3;

export function round(n: number, casas: number = ROUND_DECIMALS): number {
  if (!Number.isFinite(n)) return 0;
  const m = Math.pow(10, casas);
  // Uso de Number.EPSILON para evitar erros de precisão de ponto flutuante (ex: 1.005)
  // Garantimos que n seja tratado com precisão suficiente antes do arredondamento
  return Math.round((n + Number.EPSILON) * m) / m;
}

/** Atalho para o padrão do sistema (3 casas). */
export const round3 = (n: number): number => round(n, 3);

/** Atalho para 2 casas (monetário). */
export const round2 = (n: number): number => round(n, 2);
