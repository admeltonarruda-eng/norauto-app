/** Tipo de combustível do veículo (lista fechada) e padrão aprendido do histórico de abastecimentos. */
export const TIPOS_COMBUSTIVEL = ["Diesel S10", "Diesel S500", "Flex", "Flex aditivada", "Gasolina", "Etanol", "Elétrico 100%", "Híbrido"] as const;
export type TipoCombustivel = (typeof TIPOS_COMBUSTIVEL)[number];

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Converte texto livre (ficha, cadastro antigo) no tipo da lista; desconhecido = null. */
export function normTipoCombustivel(t: string | null | undefined): TipoCombustivel | null {
  if (!t) return null; const s = sem(t);
  if (/HIBRID/.test(s)) return "Híbrido";
  if (/ELETRIC/.test(s)) return "Elétrico 100%";
  if (/S\s*-?\s*500/.test(s)) return "Diesel S500";
  if (/DIESEL|S\s*10/.test(s)) return "Diesel S10";
  if (/FLEX/.test(s)) return /ADITIV/.test(s) ? "Flex aditivada" : "Flex";
  if (/ETANOL|ALCOOL/.test(s)) return "Etanol";
  if (/GASOLINA/.test(s)) return "Gasolina";
  return null;
}

/** Família do produto abastecido; Arla/aditivo/lubrificante não definem o tipo do veículo. */
export function familiaProduto(p: string | null | undefined): "diesel" | "gasolina" | "etanol" | "outro" | null {
  if (!p) return null; const s = sem(p);
  if (/ARLA|ALA\b|ADITIVO|DULUB|ATF|15W|TURBO|BOMBONA|CAROTE|BOCAL/.test(s) && !/GASOLINA ADITIVADA/.test(s)) return "outro";
  if (/DIESEL/.test(s)) return "diesel";
  if (/GASOLINA/.test(s)) return "gasolina";
  if (/ETANOL|ALCOOL/.test(s)) return "etanol";
  return "outro";
}

/** Padrão do histórico: precisa de 3+ abastecimentos de combustível e 80% numa família. */
export function tipoPeloHistorico(produtos: (string | null)[]): { tipo: TipoCombustivel | null; n: number; motivo: string } {
  const c = { diesel: 0, gasolina: 0, etanol: 0 };
  for (const p of produtos) { const f = familiaProduto(p); if (f && f !== "outro") c[f]++; }
  const n = c.diesel + c.gasolina + c.etanol;
  if (n < 3) return { tipo: null, n, motivo: "Poucos abastecimentos" };
  if (c.diesel / n >= 0.8) return { tipo: "Diesel S10", n, motivo: `${c.diesel} de ${n} com diesel` };
  if (c.diesel === 0 && c.gasolina > 0 && c.etanol > 0) return { tipo: "Flex", n, motivo: "Usa gasolina e etanol" };
  if (c.gasolina / n >= 0.8) return { tipo: "Gasolina", n, motivo: `${c.gasolina} de ${n} com gasolina` };
  if (c.etanol / n >= 0.8) return { tipo: "Etanol", n, motivo: `${c.etanol} de ${n} com etanol` };
  return { tipo: null, n, motivo: "Mistura diesel e gasolina — conferir" };
}

/** O produto lançado combina com o tipo do veículo? null = não dá para dizer. */
export function produtoCompativel(tipo: TipoCombustivel | null, produto: string | null): boolean | null {
  const f = familiaProduto(produto);
  if (!tipo || !f || f === "outro") return null;
  if (tipo.startsWith("Diesel")) return f === "diesel";
  if (tipo === "Elétrico 100%") return false;
  if (tipo === "Gasolina") return f === "gasolina";
  if (tipo === "Etanol") return f === "etanol";
  return f !== "diesel"; // Flex e Híbrido
}
