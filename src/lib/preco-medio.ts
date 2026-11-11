/** Preço médio por produto e períodos de fechamento dos postos (browser-safe).
 *  O preço de cada produto é a média ponderada dos lançamentos do sistema no período: soma do valor ÷ soma dos litros. */

export type Periodicidade = "semanal" | "quinzenal" | "mensal";
export const PERIODICIDADES: { v: Periodicidade; l: string }[] = [
  { v: "semanal", l: "Semanal (segunda a domingo)" },
  { v: "quinzenal", l: "Quinzenal (1–15 e 16–fim do mês)" },
  { v: "mensal", l: "Mensal" },
];

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Nome do produto para a média. Diesel sem especificação conta como Diesel S10 (padrão da frota). */
export function produtoPreco(desc: string | null | undefined): string {
  const t = semAcento(desc ?? "").trim();
  if (!t) return "Não informado";
  if (/ARLA/.test(t)) return "Arla 32";
  if (/ADITIVO|LUBRIF|OLEO|FILTRO|TURBO|15W|20W|ATF|DULUB|BOMBONA|CAROTE|BOCAL|LAVAGEM|SERVICO/.test(t) && !/OLEO DIESEL/.test(t)) return "Aditivos e outros";
  if (/DIES|DISEL|DIESL|\bS-?10\b|\bS-?500\b/.test(t)) return /S-?500/.test(t) ? "Diesel S500" : "Diesel S10";
  if (/ETANOL|ALCOOL/.test(t)) return "Etanol";
  if (/GASOLINA|GASOL/.test(t)) return /ADITIVADA|PODIUM|PREMIUM|V-?POWER/.test(t) ? "Gasolina aditivada" : "Gasolina comum";
  if (/GNV/.test(t)) return "GNV";
  return "Aditivos e outros";
}

export type LancPreco = { combustivel: string | null; litros: number | string; valor_total: number | string };
export type PrecoProduto = { produto: string; lancamentos: number; litros: number; valor: number; media: number | null; menor: number | null; maior: number | null };

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Média ponderada por produto (valor ÷ litros). Lançamentos sem litros não entram. */
export function precosMedios(lancs: LancPreco[]): PrecoProduto[] {
  const g = new Map<string, { n: number; l: number; v: number; min: number; max: number }>();
  for (const a of lancs) {
    const l = Number(a.litros), v = Number(a.valor_total);
    if (!(l > 0) || !Number.isFinite(v) || v < 0) continue;
    const k = produtoPreco(a.combustivel);
    const p = v / l;
    const x = g.get(k) ?? { n: 0, l: 0, v: 0, min: Infinity, max: -Infinity };
    x.n++; x.l += l; x.v += v; x.min = Math.min(x.min, p); x.max = Math.max(x.max, p);
    g.set(k, x);
  }
  return [...g.entries()]
    .map(([produto, x]) => ({ produto, lancamentos: x.n, litros: Math.round(x.l * 100) / 100, valor: Math.round(x.v * 100) / 100, media: x.l ? r3(x.v / x.l) : null, menor: r3(x.min), maior: r3(x.max) }))
    .sort((a, b) => b.valor - a.valor);
}

/** Preço médio de um produto (ex.: o combustível do posto); null sem lançamentos. */
export const precoMedioDe = (lancs: LancPreco[], produto: string | null | undefined) =>
  precosMedios(lancs).find((p) => p.produto === produtoPreco(produto))?.media ?? null;

// ---------- Períodos de fechamento ----------
export type Periodo = { inicio: string; fim: string; rotulo: string };

const d = (s: string) => new Date(s + "T12:00:00Z");
const iso = (x: Date) => x.toISOString().slice(0, 10);
const somaDias = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes 1..12
const pad = (n: number) => String(n).padStart(2, "0");
const br = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const rot = (inicio: string, fim: string) => `${br(inicio)} a ${br(fim)}`;

/** Fim do fechamento mensal no mês (dia de corte limitado ao último dia; sem dia = fim do mês). */
const fimMensal = (ano: number, mes: number, dia: number | null | undefined) =>
  `${ano}-${pad(mes)}-${pad(Math.min(dia && dia >= 1 ? dia : 31, ultimoDia(ano, mes)))}`;

/** Período de fechamento que contém a data. Mensal com dia de corte D: do dia seguinte ao corte anterior até o dia D. */
export function periodoDe(tipo: Periodicidade, data: string, diaFechamento?: number | null): Periodo {
  const ano = Number(data.slice(0, 4)), mes = Number(data.slice(5, 7)), dia = Number(data.slice(8, 10));
  if (tipo === "semanal") {
    const dow = (d(data).getUTCDay() + 6) % 7; // 0 = segunda
    const inicio = somaDias(data, -dow), fim = somaDias(inicio, 6);
    return { inicio, fim, rotulo: rot(inicio, fim) };
  }
  if (tipo === "quinzenal") {
    const inicio = `${ano}-${pad(mes)}-${dia <= 15 ? "01" : "16"}`;
    const fim = dia <= 15 ? `${ano}-${pad(mes)}-15` : `${ano}-${pad(mes)}-${pad(ultimoDia(ano, mes))}`;
    return { inicio, fim, rotulo: `${dia <= 15 ? "1ª" : "2ª"} quinzena (${rot(inicio, fim)})` };
  }
  let fim = fimMensal(ano, mes, diaFechamento);
  if (data > fim) { const [a, m] = mes === 12 ? [ano + 1, 1] : [ano, mes + 1]; fim = fimMensal(a, m, diaFechamento); }
  const fa = Number(fim.slice(0, 4)), fm = Number(fim.slice(5, 7));
  const [pa, pm] = fm === 1 ? [fa - 1, 12] : [fa, fm - 1];
  const inicio = somaDias(fimMensal(pa, pm, diaFechamento), 1);
  return { inicio, fim, rotulo: rot(inicio, fim) };
}

/** Fechamentos que terminam no mês (YYYY-MM), em ordem. */
export function periodosDoMes(tipo: Periodicidade, mes: string, diaFechamento?: number | null): Periodo[] {
  const ano = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  const out: Periodo[] = [];
  for (let dia = 1; dia <= ultimoDia(ano, m); dia++) {
    const p = periodoDe(tipo, `${mes}-${pad(dia)}`, diaFechamento);
    if (p.fim.startsWith(mes) && !out.some((x) => x.inicio === p.inicio)) out.push(p);
  }
  return out;
}

export const noPeriodo = (data: string, p: Pick<Periodo, "inicio" | "fim">) => data >= p.inicio && data <= p.fim;
