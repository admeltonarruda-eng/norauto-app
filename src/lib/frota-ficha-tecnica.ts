// Ficha técnica da frota: consumo real × Inmetro (browser-safe, sem I/O).
export type ClasseConsumo = "excelente" | "regular" | "ruim" | "sem_base";

/** Faixas propostas no plano aprovado: ≥95% verde, 80–95% amarelo, <80% vermelho. */
export const FAIXAS_CONSUMO = { excelente: 0.95, regular: 0.8 } as const;

export interface LeituraAbastecimento {
  km: number | null;
  litros: number | null;
  km_suspeito?: boolean | null;
}

/** Consumo real (km/l) = km rodado ÷ litros, ignorando km suspeito e o 1º abastecimento. */
export function consumoReal(leituras: LeituraAbastecimento[]): { kmL: number | null; amostras: number } {
  const ok = leituras
    .filter((l) => !l.km_suspeito && l.km != null && l.km > 0 && l.litros != null && l.litros > 0)
    .sort((a, b) => (a.km as number) - (b.km as number));
  if (ok.length < 2) return { kmL: null, amostras: 0 };
  const first = ok[0]!;
  const last = ok[ok.length - 1]!;
  const km = (last.km as number) - (first.km as number);
  const litros = ok.slice(1).reduce((s, l) => s + (l.litros as number), 0);
  if (km <= 0 || litros <= 0) return { kmL: null, amostras: 0 };
  return { kmL: km / litros, amostras: ok.length - 1 };
}

export function classificarConsumo(real: number | null, inmetro: number | null): {
  classe: ClasseConsumo;
  razao: number | null;
} {
  if (real == null || inmetro == null || inmetro <= 0 || real <= 0) return { classe: "sem_base", razao: null };
  const razao = real / inmetro;
  const classe = razao >= FAIXAS_CONSUMO.excelente ? "excelente" : razao >= FAIXAS_CONSUMO.regular ? "regular" : "ruim";
  return { classe, razao };
}

/** Chave do modelo: maiúsculas, sem acento e espaços repetidos — liga a placa à ficha. */
export function modeloChave(modelo: string | null | undefined): string {
  return (modelo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}
