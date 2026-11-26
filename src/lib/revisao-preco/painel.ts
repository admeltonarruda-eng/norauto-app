// Indicadores do painel da Revisão de Preço (browser-safe, puros). Sem dado = null ("—"), nunca zero inventado.
import type { Achado } from "./avaliacao";

export interface LinhaPainel {
  abastecimento_id: string; data: string; filial_id: string | null; placa: string; motorista: string | null; posto: string | null; produto: string | null;
  litros: number; valor_total: number; preco_litro: number | null; referencia: number | null; score: number | null; decisao: string | null;
  avaliado_em: string | null; achados: Achado[]; decisao_final: string | null; decidido_em: string | null;
}
const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const r = (n: number | null, c = 4) => (n == null ? null : Math.round(n * 10 ** c) / 10 ** c);
const APROVA = new Set(["aprovar", "aprovar_com_ressalva"]);

export function cards(l: LinhaPainel[]) {
  const av = l.filter((x) => x.decisao);
  const litros = l.reduce((a, x) => a + x.litros, 0), custo = l.reduce((a, x) => a + x.valor_total, 0);
  const presos = av.filter((x) => x.decisao === "retido" || x.decisao === "bloqueado");
  const julgados = presos.filter((x) => x.decisao_final);
  const tempos = av.filter((x) => x.avaliado_em && x.decidido_em).map((x) => (Date.parse(x.decidido_em!) - Date.parse(x.avaliado_em!)) / 3_600_000);
  return {
    total: l.length, avaliados: av.length, litros: r(litros, 2)!, custo: r(custo, 2)!, preco_medio: litros ? r(custo / litros, 3) : null,
    taxa_retencao: av.length ? r(av.filter((x) => x.decisao === "retido").length / av.length) : null,
    taxa_bloqueio: av.length ? r(av.filter((x) => x.decisao === "bloqueado").length / av.length) : null,
    /** Retidos/bloqueados que o analista acabou aprovando ÷ retidos/bloqueados já julgados. */
    falso_positivo: julgados.length ? r(julgados.filter((x) => APROVA.has(x.decisao_final!)).length / julgados.length) : null, julgados: julgados.length,
    tempo_fila_h: r(media(tempos), 1),
  };
}

export function seriePreco(l: LinhaPainel[]) {
  const m = new Map<string, { p: number[]; r: number[] }>();
  for (const x of l) { const k = x.data; const e = m.get(k) ?? { p: [], r: [] }; if (x.preco_litro != null) e.p.push(x.preco_litro); if (x.referencia != null) e.r.push(x.referencia); m.set(k, e); }
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([data, e]) => ({ data, preco: r(media(e.p), 3), referencia: r(media(e.r), 3) }));
}

export function histogramaScore(l: LinhaPainel[]) {
  const b = Array.from({ length: 10 }, (_, i) => ({ faixa: `${i * 10}–${i === 9 ? 100 : i * 10 + 9}`, n: 0 }));
  for (const x of l) if (x.score != null) b[Math.min(9, Math.floor(x.score / 10))]!.n++;
  return b;
}

export function topAchados(l: LinhaPainel[], n = 10) {
  const m = new Map<string, number>();
  for (const x of l) for (const c of new Set(x.achados.map((a) => a.codigo))) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m].map(([codigo, qtd]) => ({ codigo, qtd })).sort((a, b) => b.qtd - a.qtd).slice(0, n);
}

/** Postos: desvio médio do preço contra a referência e % de lançamentos com alerta (score > 0). */
export function rankingPostos(l: LinhaPainel[], n = 10) {
  const m = new Map<string, { d: number[]; tot: number; alerta: number }>();
  for (const x of l) { if (!x.posto || x.decisao == null) continue; const e = m.get(x.posto) ?? { d: [], tot: 0, alerta: 0 }; e.tot++; if ((x.score ?? 0) > 0) e.alerta++; if (x.preco_litro != null && x.referencia) e.d.push((x.preco_litro - x.referencia) / x.referencia); m.set(x.posto, e); }
  return [...m].map(([posto, e]) => ({ posto, desvio_medio: r(media(e.d)), incidencia: r(e.alerta / e.tot), n: e.tot }))
    .sort((a, b) => (b.desvio_medio ?? -1) - (a.desvio_medio ?? -1) || b.incidencia! - a.incidencia!).slice(0, n);
}

/** Veículos: queda média de rendimento nos alertas de consumo ((observado − benchmark) ÷ benchmark, só quedas). */
export function rankingVeiculos(l: LinhaPainel[], n = 10) {
  const m = new Map<string, number[]>();
  for (const x of l) for (const a of x.achados) if (a.codigo === "FIS_KML_DESVIO" && Number(a.esperado) > 0) { const q = (Number(a.observado) - Number(a.esperado)) / Number(a.esperado); if (q < 0) (m.get(x.placa) ?? m.set(x.placa, []).get(x.placa)!).push(q); }
  return [...m].map(([placa, q]) => ({ placa, queda_media: r(media(q))!, ocorrencias: q.length })).sort((a, b) => a.queda_media - b.queda_media).slice(0, n);
}

/** Motoristas: desvio médio absoluto do próprio padrão de consumo nos alertas de motorista. */
export function rankingMotoristas(l: LinhaPainel[], n = 10) {
  const m = new Map<string, number[]>();
  for (const x of l) for (const a of x.achados) if (a.codigo === "CMP_MOTORISTA_DESVIO" && x.motorista && Number(a.esperado) > 0) (m.get(x.motorista) ?? m.set(x.motorista, []).get(x.motorista)!).push(Math.abs(Number(a.observado) - Number(a.esperado)) / Number(a.esperado));
  return [...m].map(([motorista, d]) => ({ motorista, desvio_medio: r(media(d))!, ocorrencias: d.length })).sort((a, b) => b.desvio_medio - a.desvio_medio).slice(0, n);
}

const cel = (v: unknown) => { const s0 = v == null ? "" : String(v); const s = typeof v === "string" && /^[=+\-@\t\r]/.test(s0) ? `'${s0}` : s0; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const csv = (cab: string[], linhas: unknown[][]) => [cab, ...linhas].map((x) => x.map(cel).join(";")).join("\n");
