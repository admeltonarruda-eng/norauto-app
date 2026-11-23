import { mediasPorVeiculo } from "@/lib/abastecimento";
import { contaNaGestao } from "@/lib/base-consumo";
import { ehArla, kmPorLitroArla } from "@/lib/media-arla";

type Lanc = { placa: string; veiculo_id: string | null; data: string; litros: number; valor_total: number; km: number | null; combustivel: string | null; posto?: string | null };

const naoComb = (c: string | null) => !contaNaGestao(c);

/** Abastecimentos de uma placa em ordem, com km rodado e km/l de cada um (desde o anterior com km). */
export function linhaDoTempoPlaca<T extends Lanc>(lista: T[]) {
  const ord = [...lista].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
  let kmAnt: number | null = null;
  return ord.map((a) => {
    const comb = !naoComb(a.combustivel);
    let rodado: number | null = null, kml: number | null = null;
    if (comb && a.km != null) {
      if (kmAnt != null && a.km > kmAnt) { rodado = a.km - kmAnt; kml = Number(a.litros) > 0 ? rodado / Number(a.litros) : null; }
      kmAnt = a.km;
    }
    return { ...a, rodado, kml, combustivelReal: comb };
  });
}

export type ModeloRank = { modelo: string; veiculos: number; abastecimentos: number; litros: number; valor: number; km: number; kml: number | null; meses: number; litrosMes: number;
  /** Arla independente: litros de Arla do modelo e km rodados ÷ esses litros. */
  litrosArla: number; kmlArla: number | null };

/** Ranking por modelo: km/l = km somado ÷ litros consumidos nesses km; ordem da melhor para a pior média. */
export function rankingPorModelo(lista: Lanc[], modeloDe: (veiculoId: string | null, placa: string) => string): ModeloRank[] {
  const medias = mediasPorVeiculo(lista.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) })) as never);
  const porPlacaModelo = new Map<string, string>();
  for (const a of lista) if (!porPlacaModelo.has(a.placa)) porPlacaModelo.set(a.placa, modeloDe(a.veiculo_id, a.placa));
  const meses = new Map<string, Set<string>>();
  const qtd = new Map<string, number>();
  for (const a of lista) {
    const m = porPlacaModelo.get(a.placa) ?? "Sem modelo";
    if (!meses.has(m)) meses.set(m, new Set());
    meses.get(m)!.add(a.data.slice(0, 7));
    qtd.set(m, (qtd.get(m) ?? 0) + 1);
  }
  const arla = new Map<string, number>();
  for (const a of lista) if (ehArla(a.combustivel)) { const m = porPlacaModelo.get(a.placa) ?? "Sem modelo"; arla.set(m, (arla.get(m) ?? 0) + Number(a.litros)); }
  const agg = new Map<string, { v: number; litros: number; valor: number; km: number; litrosKm: number }>();
  for (const x of medias) {
    const m = porPlacaModelo.get(x.placa) ?? "Sem modelo";
    const g = agg.get(m) ?? { v: 0, litros: 0, valor: 0, km: 0, litrosKm: 0 };
    g.v++; g.litros += x.litros; g.valor += x.valor;
    if (x.kml && x.km && x.km > 0) { g.km += x.km; g.litrosKm += x.km / x.kml; }
    agg.set(m, g);
  }
  return [...agg].map(([modelo, g]) => {
    const n = meses.get(modelo)?.size ?? 1;
    return { modelo, veiculos: g.v, abastecimentos: qtd.get(modelo) ?? 0, litros: g.litros, valor: g.valor, km: g.km, kml: g.litrosKm > 0 ? g.km / g.litrosKm : null, meses: n, litrosMes: g.litros / n, litrosArla: arla.get(modelo) ?? 0, kmlArla: kmPorLitroArla(g.km, arla.get(modelo) ?? 0) };
  }).sort((a, b) => (b.kml ?? -1) - (a.kml ?? -1) || b.litros - a.litros);
}

export type Variacao = { chave: string; modelo: string; kmlA: number | null; kmlB: number | null; delta: number | null; pct: number | null; litrosA: number; litrosB: number };

const mediaKml = (l: { rodado: number | null; kml: number | null; litros: number }[]) => {
  const r = l.filter((x) => x.kml != null); const km = r.reduce((s, x) => s + (x.rodado ?? 0), 0); const lt = r.reduce((s, x) => s + Number(x.litros), 0);
  return lt > 0 ? km / lt : null;
};
const dentro = (d: string, p: { ini: string; fim: string }) => d >= p.ini && d <= p.fim;
const variar = (a: number | null, b: number | null) => (a != null && b != null ? { delta: b - a, pct: a > 0 ? ((b - a) / a) * 100 : null } : { delta: null, pct: null });

/**
 * Compara a média km/l entre o período A (anterior) e B (atual), por veículo e por modelo.
 * O km/l de cada abastecimento usa o anterior mesmo fora do período, para o primeiro do período não se perder.
 * Ordem: maiores quedas primeiro.
 */
export function compararPeriodos(lista: Lanc[], a: { ini: string; fim: string }, b: { ini: string; fim: string }, modeloDe: (veiculoId: string | null, placa: string) => string) {
  const porPlaca = new Map<string, Lanc[]>();
  for (const x of lista) { const g = porPlaca.get(x.placa) ?? []; g.push(x); porPlaca.set(x.placa, g); }
  const veiculos: Variacao[] = [];
  const porModelo = new Map<string, { A: ReturnType<typeof linhaDoTempoPlaca>; B: ReturnType<typeof linhaDoTempoPlaca> }>();
  for (const [placa, g] of porPlaca) {
    const t = linhaDoTempoPlaca(g);
    const A = t.filter((x) => dentro(x.data, a)), B = t.filter((x) => dentro(x.data, b));
    if (!A.length && !B.length) continue;
    const modelo = modeloDe(g[0]!.veiculo_id, placa);
    const kmlA = mediaKml(A), kmlB = mediaKml(B);
    veiculos.push({ chave: placa, modelo, kmlA, kmlB, ...variar(kmlA, kmlB), litrosA: A.reduce((s, x) => s + Number(x.litros), 0), litrosB: B.reduce((s, x) => s + Number(x.litros), 0) });
    const m = porModelo.get(modelo) ?? { A: [], B: [] }; m.A.push(...A); m.B.push(...B); porModelo.set(modelo, m);
  }
  const modelos: Variacao[] = [...porModelo].map(([modelo, m]) => {
    const kmlA = mediaKml(m.A), kmlB = mediaKml(m.B);
    return { chave: modelo, modelo, kmlA, kmlB, ...variar(kmlA, kmlB), litrosA: m.A.reduce((s, x) => s + Number(x.litros), 0), litrosB: m.B.reduce((s, x) => s + Number(x.litros), 0) };
  });
  const ord = (x: Variacao, y: Variacao) => (x.pct ?? Infinity) - (y.pct ?? Infinity);
  return { veiculos: veiculos.sort(ord), modelos: modelos.sort(ord) };
}

export const LIMITE_DESVIO_MODELO = 20; // % acima/abaixo da média do modelo que vira alerta

export type AlertaConsumo = { placa: string; modelo: string; kml: number; kmlModelo: number; pct: number; tipo: "abaixo" | "acima" };

/** Veículos cuja média km/l fica mais de LIMITE_DESVIO_MODELO% abaixo ou acima da média do próprio modelo (modelo com 2+ veículos). */
export function alertasConsumoModelo(lista: Lanc[], modeloDe: (veiculoId: string | null, placa: string) => string, limite = LIMITE_DESVIO_MODELO): AlertaConsumo[] {
  const rank = new Map(rankingPorModelo(lista, modeloDe).map((r) => [r.modelo, r]));
  const porPlaca = new Map<string, Lanc[]>();
  for (const x of lista) { const g = porPlaca.get(x.placa) ?? []; g.push(x); porPlaca.set(x.placa, g); }
  const out: AlertaConsumo[] = [];
  for (const [placa, g] of porPlaca) {
    const modelo = modeloDe(g[0]!.veiculo_id, placa); const r = rank.get(modelo);
    if (!r?.kml || r.veiculos < 2) continue;
    const t = linhaDoTempoPlaca(g).filter((x) => x.kml != null);
    const lt = t.reduce((s, x) => s + Number(x.litros), 0); if (!lt) continue;
    const kml = t.reduce((s, x) => s + (x.rodado ?? 0), 0) / lt;
    const pct = ((kml - r.kml) / r.kml) * 100;
    if (Math.abs(pct) > limite) out.push({ placa, modelo, kml, kmlModelo: r.kml, pct, tipo: pct < 0 ? "abaixo" : "acima" });
  }
  return out.sort((a, b) => a.pct - b.pct);
}

export type MotoristaRank = { motorista: string; abastecimentos: number; veiculos: number; litros: number; valor: number; km: number; kml: number | null; indice: number | null; linhas: (ReturnType<typeof linhaDoTempoPlaca<Lanc & { motorista?: string | null }>>[number] & { modelo: string; esperado: number | null })[] };

/**
 * Ranking por motorista: km/l de cada abastecimento (km desde o anterior da placa ÷ litros) é atribuído a quem abasteceu.
 * Índice = km/l do motorista ÷ média dos modelos que ele dirigiu (100 = na média), para não punir quem dirige veículo mais pesado.
 */
export function rankingPorMotorista<T extends Lanc & { motorista?: string | null }>(lista: T[], modeloDe: (veiculoId: string | null, placa: string) => string, periodo?: { ini: string; fim: string }, refModelos?: Map<string, number | null>): MotoristaRank[] {
  const modelos = refModelos ?? new Map(rankingPorModelo(lista, modeloDe).map((r) => [r.modelo, r.kml]));
  const porPlaca = new Map<string, T[]>();
  for (const x of lista) { const g = porPlaca.get(x.placa) ?? []; g.push(x); porPlaca.set(x.placa, g); }
  const agg = new Map<string, { placas: Set<string>; litros: number; valor: number; km: number; lt: number; ref: number; linhas: MotoristaRank["linhas"] }>();
  for (const [placa, g] of porPlaca) {
    const modelo = modeloDe(g[0]!.veiculo_id, placa); const refM = modelos.get(modelo) ?? null;
    for (const l of linhaDoTempoPlaca(g)) {
      if (periodo && (l.data < periodo.ini || l.data > periodo.fim)) continue;
      const m = l.motorista?.trim() || "Sem motorista";
      const a = agg.get(m) ?? { placas: new Set(), litros: 0, valor: 0, km: 0, lt: 0, ref: 0, linhas: [] };
      a.placas.add(placa); a.litros += Number(l.litros); a.valor += Number(l.valor_total);
      if (l.kml != null && l.rodado) { a.km += l.rodado; a.lt += Number(l.litros); if (refM) a.ref += l.rodado / refM; }
      a.linhas.push({ ...l, modelo, esperado: l.kml != null && l.rodado && refM ? l.rodado / refM : null }); agg.set(m, a);
    }
  }
  return [...agg].map(([motorista, a]) => ({
    motorista, abastecimentos: a.linhas.length, veiculos: a.placas.size, litros: a.litros, valor: a.valor, km: a.km,
    kml: a.lt ? a.km / a.lt : null, indice: a.ref && a.lt ? (a.ref / a.lt) * 100 : null, // litros esperados na média do modelo ÷ litros reais
    linhas: a.linhas.sort((x, y) => x.data.localeCompare(y.data)),
  })).sort((x, y) => (y.indice ?? -1) - (x.indice ?? -1) || y.litros - x.litros);
}

export type MesMotorista = { mes: string; abastecimentos: number; litros: number; kml: number | null; indice: number | null; variacao: number | null };

/** Evolução mês a mês de um motorista (km/l e índice vs média do modelo); variação = pontos de índice contra o mês anterior com índice. */
export function evolucaoMensalMotorista(m: MotoristaRank): MesMotorista[] {
  const g = new Map<string, { n: number; litros: number; km: number; lt: number; esp: number; ltEsp: number }>();
  for (const l of m.linhas) {
    const k = l.data.slice(0, 7); const a = g.get(k) ?? { n: 0, litros: 0, km: 0, lt: 0, esp: 0, ltEsp: 0 };
    a.n++; a.litros += Number(l.litros);
    if (l.kml != null && l.rodado) { a.km += l.rodado; a.lt += Number(l.litros); }
    if (l.esperado) { a.esp += l.esperado; a.ltEsp += Number(l.litros); }
    g.set(k, a);
  }
  let ant: number | null = null;
  return [...g].sort(([a], [b]) => a.localeCompare(b)).map(([mes, a]) => {
    const indice = a.ltEsp ? (a.esp / a.ltEsp) * 100 : null;
    const variacao = indice != null && ant != null ? indice - ant : null;
    if (indice != null) ant = indice;
    return { mes, abastecimentos: a.n, litros: a.litros, kml: a.lt ? a.km / a.lt : null, indice, variacao };
  });
}

export type VeiculoContrato = { placa: string; modelo: string; abastecimentos: number; litros: number; valor: number; km: number; kml: number | null; kmlModelo: number | null; indice: number | null };
export type GrupoContrato = { contractId: string | null; veiculos: VeiculoContrato[]; motoristas: MotoristaRank[]; litros: number; valor: number; km: number; kml: number | null; indice: number | null };

/**
 * Médias por contrato do veículo: veículos e motoristas de cada contrato, da melhor para a pior média.
 * Índice (100 = média do modelo) usa a média de cada modelo na frota inteira, para comparar contratos de forma justa.
 */
export function mediasPorContrato<T extends Lanc & { motorista?: string | null }>(lista: T[], modeloDe: (veiculoId: string | null, placa: string) => string, contratoDe: (veiculoId: string | null) => string | null): GrupoContrato[] {
  const ref = new Map(rankingPorModelo(lista, modeloDe).map((r) => [r.modelo, r.kml]));
  const porContrato = new Map<string, T[]>();
  for (const a of lista) { const k = contratoDe(a.veiculo_id) ?? ""; const g = porContrato.get(k) ?? []; g.push(a); porContrato.set(k, g); }
  const out: GrupoContrato[] = [];
  for (const [k, g] of porContrato) {
    const porPlaca = new Map<string, T[]>();
    for (const a of g) { const x = porPlaca.get(a.placa) ?? []; x.push(a); porPlaca.set(a.placa, x); }
    const veiculos: VeiculoContrato[] = [];
    let km = 0, lt = 0, esp = 0, ltEsp = 0;
    for (const [placa, ls] of porPlaca) {
      const modelo = modeloDe(ls[0]!.veiculo_id, placa); const kmlModelo = ref.get(modelo) ?? null;
      const t = linhaDoTempoPlaca(ls).filter((x) => x.combustivelReal);
      const c = t.filter((x) => x.kml != null && x.rodado);
      const vkm = c.reduce((s, x) => s + (x.rodado ?? 0), 0), vlt = c.reduce((s, x) => s + Number(x.litros), 0);
      const kml = vlt ? vkm / vlt : null;
      km += vkm; lt += vlt; if (kmlModelo && vlt) { esp += vkm / kmlModelo; ltEsp += vlt; }
      veiculos.push({ placa, modelo, abastecimentos: t.length, litros: t.reduce((s, x) => s + Number(x.litros), 0), valor: t.reduce((s, x) => s + Number(x.valor_total), 0), km: vkm, kml, kmlModelo, indice: kml != null && kmlModelo ? (kml / kmlModelo) * 100 : null });
    }
    veiculos.sort((a, b) => (b.indice ?? -1) - (a.indice ?? -1) || (b.kml ?? -1) - (a.kml ?? -1));
    out.push({ contractId: k || null, veiculos, motoristas: rankingPorMotorista(g, modeloDe, undefined, ref),
      litros: veiculos.reduce((s, v) => s + v.litros, 0), valor: veiculos.reduce((s, v) => s + v.valor, 0), km, kml: lt ? km / lt : null, indice: ltEsp ? (esp / ltEsp) * 100 : null });
  }
  return out.sort((a, b) => (b.indice ?? -1) - (a.indice ?? -1));
}

export type PontoEvolucao = { periodo: string; litros: number; valor: number; km: number; kml: number | null; indice: number | null };

/** Evolução por mês ("AAAA-MM") ou por ano ("AAAA") de cada contrato e da frota toda (chave "*"); índice vs média do modelo na frota. */
export function evolucaoPorContrato<T extends Lanc>(lista: T[], modeloDe: (veiculoId: string | null, placa: string) => string, contratoDe: (veiculoId: string | null) => string | null, por: "mes" | "ano"): Map<string, PontoEvolucao[]> {
  const ref = new Map(rankingPorModelo(lista, modeloDe).map((r) => [r.modelo, r.kml]));
  const porPlaca = new Map<string, T[]>();
  for (const a of lista) { const g = porPlaca.get(a.placa) ?? []; g.push(a); porPlaca.set(a.placa, g); }
  const acc = new Map<string, Map<string, { litros: number; valor: number; km: number; lt: number; esp: number; ltEsp: number }>>();
  const somar = (k: string, p: string, l: ReturnType<typeof linhaDoTempoPlaca<T>>[number], refM: number | null) => {
    const m = acc.get(k) ?? new Map(); const a = m.get(p) ?? { litros: 0, valor: 0, km: 0, lt: 0, esp: 0, ltEsp: 0 };
    a.litros += Number(l.litros); a.valor += Number(l.valor_total);
    if (l.kml != null && l.rodado) { a.km += l.rodado; a.lt += Number(l.litros); if (refM) { a.esp += l.rodado / refM; a.ltEsp += Number(l.litros); } }
    m.set(p, a); acc.set(k, m);
  };
  for (const [placa, g] of porPlaca) {
    const refM = ref.get(modeloDe(g[0]!.veiculo_id, placa)) ?? null; const c = contratoDe(g[0]!.veiculo_id) ?? "";
    for (const l of linhaDoTempoPlaca(g)) { if (!l.combustivelReal) continue; const p = por === "mes" ? l.data.slice(0, 7) : l.data.slice(0, 4); somar(c, p, l, refM); somar("*", p, l, refM); }
  }
  return new Map([...acc].map(([k, m]) => [k, [...m].sort(([a], [b]) => a.localeCompare(b)).map(([periodo, a]) => ({ periodo, litros: a.litros, valor: a.valor, km: a.km, kml: a.lt ? a.km / a.lt : null, indice: a.ltEsp ? (a.esp / a.ltEsp) * 100 : null }))]));
}

export type VariacaoContrato = { contractId: string; de: string; ate: string; indiceDe: number | null; indiceAte: number | null; dIndice: number | null; kmlDe: number | null; kmlAte: number | null; dKmlPct: number | null };

/** Variação de cada contrato entre o primeiro e o último mês com km/l na evolução mensal (ignora a chave "*" da frota); maiores altas primeiro. */
export function variacaoContratos(evMes: Map<string, PontoEvolucao[]>, modo: "periodo" | "mesAnterior" = "periodo"): VariacaoContrato[] {
  const out: VariacaoContrato[] = [];
  for (const [k, ev] of evMes) {
    if (k === "*") continue;
    const v = ev.filter((e) => e.kml != null); if (v.length < 2) continue;
    const b = v[v.length - 1]!, a = modo === "mesAnterior" ? v[v.length - 2]! : v[0]!;
    out.push({ contractId: k, de: a.periodo, ate: b.periodo, indiceDe: a.indice, indiceAte: b.indice, dIndice: a.indice != null && b.indice != null ? b.indice - a.indice : null, kmlDe: a.kml, kmlAte: b.kml, dKmlPct: a.kml ? ((b.kml! - a.kml) / a.kml) * 100 : null });
  }
  return out.sort((x, y) => (y.dIndice ?? -1e9) - (x.dIndice ?? -1e9));
}

export type LimitesVariacao = { indicePontos: number; kmlPct: number };
export const LIMITES_VARIACAO_PADRAO: LimitesVariacao = { indicePontos: 10, kmlPct: 10 };
export type AlertaVariacao = VariacaoContrato & { motivos: string[]; queda: boolean };

/** Contratos cuja variação de índice (pontos) ou km/l (%) passa do limite, em módulo; quedas primeiro. */
export function alertasVariacaoContratos(vars: VariacaoContrato[], lim: LimitesVariacao): AlertaVariacao[] {
  const out: AlertaVariacao[] = [];
  for (const v of vars) {
    const m: string[] = [];
    if (v.dIndice != null && Math.abs(v.dIndice) > lim.indicePontos) m.push(`índice ${v.dIndice > 0 ? "+" : ""}${Math.round(v.dIndice)} pts`);
    if (v.dKmlPct != null && Math.abs(v.dKmlPct) > lim.kmlPct) m.push(`km/l ${v.dKmlPct > 0 ? "+" : ""}${v.dKmlPct.toFixed(1).replace(".", ",")}%`);
    if (m.length) out.push({ ...v, motivos: m, queda: (v.dIndice ?? 0) < 0 || (v.dKmlPct ?? 0) < 0 });
  }
  return out.sort((a, b) => Number(b.queda) - Number(a.queda) || Math.abs(b.dIndice ?? 0) - Math.abs(a.dIndice ?? 0));
}
