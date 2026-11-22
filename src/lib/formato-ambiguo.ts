// Formato ambíguo de litros/valor (ex.: Monday lê "1.090" como 1,09 ou perde a vírgula dos centavos).
// Browser-safe: mesma regra para o robô do Monday (alerta) e para a base das médias (fica fora até revisão).
import { ehCombustivel } from "./fatura-posto";

export const FAIXA_PRECO_LITRO = { min: 3, max: 12 } as const; // R$/L plausível para combustível
export const LITROS_MAX = 1000; // acima disso num único abastecimento é quase sempre ponto de milhar
export const VALOR_MIN = 5; // R$ abaixo disso num abastecimento é valor truncado

export type AchadoFormato = { campo: "litros" | "valor"; motivo: string; sugestao: { litros: number; valor_total: number } | null };

const FATORES = [10, 100, 1000];
const ok = (l: number, v: number) => l > 0 && l <= LITROS_MAX && v >= VALOR_MIN && v / l >= FAIXA_PRECO_LITRO.min && v / l <= FAIXA_PRECO_LITRO.max;

/** Devolve o achado quando litros/valor parecem digitados no formato errado; null quando estão plausíveis ou não é combustível. */
export function formatoAmbiguo(a: { litros: number | string | null; valor_total: number | string | null; combustivel?: string | null }): AchadoFormato | null {
  if (a.combustivel && !ehCombustivel(a.combustivel)) return null; // Arla/óleo têm outra faixa de preço
  const l = Number(a.litros), v = Number(a.valor_total);
  if (!(l > 0) || !(v >= 0)) return null;
  if (ok(l, v)) return null;
  // Procura um único ajuste de casas (÷ litros ou × / ÷ valor) que torne o lançamento plausível.
  const cands: { campo: "litros" | "valor"; litros: number; valor_total: number; txt: string }[] = [];
  for (const f of FATORES) {
    if (ok(l / f, v)) cands.push({ campo: "litros", litros: +(l / f).toFixed(3), valor_total: v, txt: `litros ÷ ${f}` });
    if (ok(l, v * f)) cands.push({ campo: "valor", litros: l, valor_total: +(v * f).toFixed(2), txt: `valor × ${f}` });
    if (ok(l, v / f)) cands.push({ campo: "valor", litros: l, valor_total: +(v / f).toFixed(2), txt: `valor ÷ ${f}` });
  }
  const preco = v / l;
  const campo: "litros" | "valor" = l > LITROS_MAX ? "litros" : "valor";
  const base = `${l.toLocaleString("pt-BR")} L por R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (R$ ${preco.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}/L)`;
  if (cands.length === 1) { const c = cands[0]!; return { campo: c.campo, motivo: `Formato ambíguo: ${base}. Provável ${c.txt} → ${c.litros.toLocaleString("pt-BR")} L por R$ ${c.valor_total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}. Conferir no cupom.`, sugestao: { litros: c.litros, valor_total: c.valor_total } }; }
  return { campo, motivo: `Formato ambíguo: ${base}. Sem correção única — conferir no cupom.`, sugestao: null };
}

/** Lançamentos com formato ambíguo ficam fora das médias e KPIs até a revisão corrigir o registro. */
export const emRevisaoFormato = (a: { litros: number | string | null; valor_total: number | string | null; combustivel?: string | null }) => formatoAmbiguo(a) != null;
