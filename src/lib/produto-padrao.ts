/** Nome padrão do produto abastecido, seja qual for a grafia do fornecedor (só exibição; valor gravado não muda). */
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export type ProdutoPadrao = "Diesel S10" | "Diesel S500" | "Diesel" | "Arla 32" | "Gasolina" | "Álcool" | "Elétrico" | "Óleos e aditivos";
export function produtoPadrao(p: string | null | undefined): ProdutoPadrao | null {
  if (!p || !p.trim()) return null; const s = sem(p);
  if (/ARLA|\bALA\b/.test(s)) return "Arla 32";
  if (/ELETRIC|KWH/.test(s)) return "Elétrico";
  if (/ADITIVO|DULUB|ATF|15W|TURBO|OLEO LUB|LUBRIF|BOMBONA|CAROTE|BOCAL/.test(s) && !/DIESEL|GASOLINA/.test(s)) return "Óleos e aditivos";
  if (/S\s*-?\s*500/.test(s)) return "Diesel S500";
  if (/S\s*-?\s*10\b/.test(s)) return "Diesel S10";
  if (/DIESEL/.test(s)) return "Diesel";
  if (/GASOLINA/.test(s)) return "Gasolina";
  if (/ETANOL|ALCOOL/.test(s)) return "Álcool";
  return "Óleos e aditivos";
}
