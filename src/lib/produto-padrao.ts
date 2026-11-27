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
  if (/ONU\s*-?\s*1202/.test(s)) return "Diesel S10"; // "ONU 1202, OLEO DIESEL" = Diesel S10 (decisão do usuário)
  if (/DIESEL/.test(s)) return "Diesel";
  if (/GASOLINA/.test(s)) return "Gasolina";
  if (/ETANOL|ALCOOL/.test(s)) return "Álcool";
  return "Óleos e aditivos";
}

export const PADROES_CLASSIFICAVEIS: ProdutoPadrao[] = ["Diesel S10", "Diesel S500", "Arla 32", "Gasolina", "Álcool", "Elétrico", "Óleos e aditivos"];
/** Chave do nome do fornecedor (sem acento, maiúsculo, espaços únicos, sem pontuação final) — vale para todos os fornecedores. */
export const chaveNomeProduto = (p: string) => sem(p).replace(/[.;,:\s]+$/g, "").replace(/\s+/g, " ").trim();
export type ClassificacaoProduto = { padrao: ProdutoPadrao | null; origem: "regra" | "aprendido" | "nao_reconhecido" };
/** Nome padrão: classificação aprendida (feita por uma pessoa) vence; senão a regra; nome que só cai no "resto" fica não reconhecido. */
export function classificarProduto(p: string | null | undefined, aprendidos: ReadonlyMap<string, string>): ClassificacaoProduto {
  if (!p || !p.trim()) return { padrao: null, origem: "regra" };
  const a = aprendidos.get(chaveNomeProduto(p));
  if (a) return { padrao: a as ProdutoPadrao, origem: "aprendido" };
  const s = sem(p);
  const conhecido = /ARLA|\bALA\b|ELETRIC|KWH|ADITIVO|DULUB|ATF|15W|TURBO|OLEO LUB|LUBRIF|BOMBONA|CAROTE|BOCAL|DIESEL|S\s*-?\s*500|S\s*-?\s*10\b|GASOLINA|ETANOL|ALCOOL/.test(s);
  return conhecido ? { padrao: produtoPadrao(p), origem: "regra" } : { padrao: null, origem: "nao_reconhecido" };
}
