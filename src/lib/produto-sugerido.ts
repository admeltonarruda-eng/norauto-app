/** Sugestão de produto para abastecimento sem produto: tipo do veículo (cadastro → ficha aprovada → histórico) × preço por litro. */
import { familiaProduto, normTipoCombustivel, tipoPeloHistorico, type TipoCombustivel } from "./tipo-combustivel";

export type LancProduto = { id: string; veiculo_id: string | null; filial_id: string | null; litros: number | null; valor_total: number | null; combustivel: string | null };
export type SugestaoProduto = { id: string; produto: string; confianca: "alta" | "media"; motivo: string };
const TOL = 0.15;

const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : null; };
const pl = (l: LancProduto) => (l.litros && l.litros > 0 && l.valor_total != null ? Number(l.valor_total) / Number(l.litros) : null);
const PRODUTO = { diesel: "DIESEL", gasolina: "GASOLINA", etanol: "ETANOL" } as const;

/** Mediana do R$/L por filial × produto (DIESEL, GASOLINA, ETANOL, ARLA) a partir dos lançamentos com produto. */
export function medianasPreco(lancs: LancProduto[]): Map<string, number> {
  const g = new Map<string, number[]>();
  for (const l of lancs) {
    const p = pl(l); if (p == null || !l.combustivel) continue;
    const f = familiaProduto(l.combustivel); const prod = f && f !== "outro" ? PRODUTO[f] : /ARLA/.test(l.combustivel.toUpperCase()) ? "ARLA" : null;
    if (!prod) continue; const k = `${l.filial_id ?? ""}|${prod}`; (g.get(k) ?? g.set(k, []).get(k)!).push(p);
  }
  const out = new Map<string, number>(); for (const [k, v] of g) if (v.length >= 5) out.set(k, mediana(v)!); return out;
}

/** Produtos que o veículo pode usar, em ordem de preferência pelo histórico. */
function candidatos(tipo: TipoCombustivel, hist: (string | null)[]): string[] {
  if (tipo.startsWith("Diesel")) return ["DIESEL", "ARLA"];
  if (tipo === "Gasolina") return ["GASOLINA"];
  if (tipo === "Etanol") return ["ETANOL"];
  if (tipo === "Elétrico 100%") return [];
  const g = hist.filter((p) => familiaProduto(p) === "gasolina").length, e = hist.filter((p) => familiaProduto(p) === "etanol").length;
  return e > g ? ["ETANOL", "GASOLINA"] : ["GASOLINA", "ETANOL"];
}

/**
 * Alta = tipo conhecido e o R$/L cabe (±15%) em exatamente um produto possível → aplicada sozinha (registrada, com desfazer).
 * Média = só um palpite (cabe em mais de um, ou tipo só pelo histórico sem preço) → fica para uma pessoa.
 */
export function sugerirProdutos(semProduto: LancProduto[], tipoCadastro: Map<string, string | null>, historico: Map<string, (string | null)[]>, med: Map<string, number>, tanque: Map<string, number | null> = new Map()): SugestaoProduto[] {
  const out: SugestaoProduto[] = [];
  for (const l of semProduto) {
    if (l.combustivel || !l.veiculo_id) continue;
    const hist = historico.get(l.veiculo_id) ?? [];
    const cad = normTipoCombustivel(tipoCadastro.get(l.veiculo_id) ?? null);
    const ph = tipoPeloHistorico(hist);
    const tipo = cad ?? ph.tipo; if (!tipo) continue;
    const origem = cad ? `veículo cadastrado como ${cad}` : `histórico da placa (${ph.motivo})`;
    const cands = candidatos(tipo, hist); if (!cands.length) continue;
    const p = pl(l);
    const cabem = p == null ? [] : cands.filter((c) => { const m = med.get(`${l.filial_id ?? ""}|${c}`); return m != null && Math.abs(p - m) / m <= TOL; });
    // Litros acima do tanque do cadastro (+10%) nunca viram "alta": pode ser lançamento errado ou outro veículo.
    const tq = tanque.get(l.veiculo_id) ?? null;
    if (cabem.length === 1 && cabem[0] !== "ARLA" && tq && l.litros && Number(l.litros) > tq * 1.1) { out.push({ id: l.id, produto: cabem[0]!, confianca: "media", motivo: `${origem}; ${Number(l.litros)} L acima do tanque de ${tq} L — conferir` }); continue; }
    if (cabem.length === 1) out.push({ id: l.id, produto: cabem[0]!, confianca: "alta", motivo: `${origem}; R$/L ${p!.toFixed(3)} dentro de ±15% da mediana de ${cabem[0]} na filial` });
    else if (cabem.length > 1) out.push({ id: l.id, produto: cabem[0]!, confianca: "media", motivo: `${origem}; preço serve para ${cabem.join(" ou ")}` });
    else if (cands[0] !== "ARLA") out.push({ id: l.id, produto: cands[0]!, confianca: "media", motivo: `${origem}; preço fora do padrão — conferir` });
  }
  return out;
}
