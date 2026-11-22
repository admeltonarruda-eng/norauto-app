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

export interface FichaModelo { tanque_l: number | null; consumo_cidade_km_l: number | null; consumo_estrada_km_l: number | null; combustivel: string | null; situacao: string }
/** Consumo de referência da ficha = média de cidade e estrada (ou o único informado). */
export function consumoFicha(f: Pick<FichaModelo, "consumo_cidade_km_l" | "consumo_estrada_km_l">): number | null {
  const c = f.consumo_cidade_km_l, e = f.consumo_estrada_km_l;
  return c != null && e != null ? (Number(c) + Number(e)) / 2 : c ?? e ?? null;
}
/** Valor da placa vence; sem valor próprio, herda da ficha APROVADA do modelo. Sugerida/rejeitada nunca vale. */
export function parametrosEfetivos(
  placa: { capacidade_tanque_l?: number | null; consumo_homologado_km_l?: number | null; combustivel_padrao?: string | null } | null,
  ficha: FichaModelo | null,
): { capacidade_tanque_l: number | null; consumo_homologado_km_l: number | null; combustivel_padrao: string | null; origem_tanque: "placa" | "modelo" | null; origem_consumo: "placa" | "modelo" | null } {
  const f = ficha?.situacao === "aprovado" ? ficha : null;
  const tq = placa?.capacidade_tanque_l ?? null, cs = placa?.consumo_homologado_km_l ?? null;
  const ftq = f?.tanque_l != null ? Number(f.tanque_l) : null, fcs = f ? consumoFicha(f) : null;
  return {
    capacidade_tanque_l: tq ?? ftq, consumo_homologado_km_l: cs ?? fcs,
    combustivel_padrao: placa?.combustivel_padrao ?? f?.combustivel ?? null,
    origem_tanque: tq != null ? "placa" : ftq != null ? "modelo" : null,
    origem_consumo: cs != null ? "placa" : fcs != null ? "modelo" : null,
  };
}
