/** Repactuação contratual de combustível (browser-safe).
 *  Diz a qual contrato pertence cada abastecimento, soma o que foi gasto nos últimos 12 meses,
 *  monta o histórico de preço por quinzena e a memória de cálculo:
 *  impacto = variação do combustível × participação do combustível na composição do contrato. */
import { produtoPreco } from "./preco-medio";

export type ContratoRepac = { id: string; numero_contrato: string; contratada: string; cnpj?: string | null };
export type VeiculoRepac = { id: string; placa: string; modelo?: string | null; contract_id: string | null };
export type LancRepac = {
  id: string; data: string; placa: string; veiculo_id: string | null; contrato_ref: string | null;
  combustivel: string | null; litros: number | string; valor_total: number | string; km: number | null; posto?: string | null;
};
export type Motivo = "referencia" | "referencia_aprendida" | "veiculo_no_contrato" | "reserva" | "outro_cliente";
export const MOTIVO_LABEL: Record<Motivo, string> = {
  referencia: "Contrato informado no lançamento",
  referencia_aprendida: "Contrato reconhecido pelo histórico",
  veiculo_no_contrato: "Sem contrato no lançamento — veículo está no contrato",
  reserva: "Veículo reserva/disponível na data",
  outro_cliente: "Lançado para outro cliente",
};
export type Atribuicao = { lanc: LancRepac; contractId: string | null; motivo: Motivo; ambiguo: boolean };

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const num = (v: number | string | null | undefined) => (typeof v === "number" ? v : Number(v ?? 0)) || 0;
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

const PALAVRAS_GENERICAS = new Set(["COMPANHIA", "CIA", "EMPRESA", "GRUPO", "LTDA", "EIRELI", "DO", "DA", "DE", "DOS", "DAS", "E", "SA", "S", "A", "ME", "EPP"]);
export const ehReserva = (ref: string | null | undefined) => /RESERVA|DISPON|PARADO|OFICINA|SEM CONTRATO|BACKUP/.test(semAcento(ref ?? ""));
export const normRef = (ref: string | null | undefined) => semAcento(ref ?? "").replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Primeira palavra que identifica o cliente (ignora "Companhia", "Ltda" etc.). */
export function palavraChave(nome: string | null | undefined): string | null {
  for (const t of normRef(nome).split(" ")) if (t.length >= 4 && !PALAVRAS_GENERICAS.has(t)) return t;
  return null;
}

/** Distância de edição com troca de letras vizinhas (VOTORANTIN≈VOTORANTIM, STHIL≈STIHL). */
function distancia(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const parecido = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && distancia(a, b) <= 1);

const clienteDe = (c: ContratoRepac) => (c.cnpj ?? "").replace(/\D/g, "").slice(0, 8) || normRef(c.contratada);

/** Contratos cujo cliente tem o mesmo nome do texto do lançamento. */
export function contratosPorNome(ref: string | null | undefined, contratos: ContratoRepac[]): ContratoRepac[] {
  const k = palavraChave(ref);
  if (!k || ehReserva(ref)) return [];
  return contratos.filter((c) => { const kc = palavraChave(c.contratada); return !!kc && parecido(k, kc); });
}

/** Aprende, pelo histórico, qual contrato cada texto representa quando o nome não bate
 *  (ex.: "AGROPALMA S/A" é o contrato da Companhia Refinadora): o contrato atual da maioria (≥ 60%, mínimo 3) dos veículos que usam o texto. */
export function aprenderReferencias(lancs: LancRepac[], veiculos: VeiculoRepac[], contratos: ContratoRepac[]): Map<string, string> {
  const contratoDoVeiculo = new Map(veiculos.map((v) => [v.id, v.contract_id]));
  const cont = new Map<string, Map<string, number>>();
  for (const l of lancs) {
    const k = normRef(l.contrato_ref);
    if (!k || ehReserva(l.contrato_ref) || contratosPorNome(l.contrato_ref, contratos).length) continue;
    const cid = l.veiculo_id ? contratoDoVeiculo.get(l.veiculo_id) : null;
    if (!cid) continue;
    const m = cont.get(k) ?? new Map<string, number>();
    m.set(cid, (m.get(cid) ?? 0) + 1);
    cont.set(k, m);
  }
  const out = new Map<string, string>();
  for (const [k, m] of cont) {
    const total = [...m.values()].reduce((s, n) => s + n, 0);
    const [melhor, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n >= 3 && n / total >= 0.6) out.set(k, melhor);
  }
  return out;
}

/** Contrato de cada abastecimento. O texto do lançamento (contrato na data) vence o contrato atual do veículo;
 *  quando o cliente tem mais de um contrato, vale o do veículo se for um deles. */
export function atribuirLancamentos(lancs: LancRepac[], veiculos: VeiculoRepac[], contratos: ContratoRepac[], aprendidas = aprenderReferencias(lancs, veiculos, contratos)): Atribuicao[] {
  const contratoDoVeiculo = new Map(veiculos.map((v) => [v.id, v.contract_id]));
  const porId = new Map(contratos.map((c) => [c.id, c]));
  const cacheCand = new Map<string, { ids: string[]; aprendida: boolean }>();
  const candidatos = (ref: string | null) => {
    const k = normRef(ref);
    const hit = cacheCand.get(k);
    if (hit) return hit;
    let ids = contratosPorNome(ref, contratos).map((c) => c.id);
    let aprendida = false;
    if (!ids.length && aprendidas.has(k)) {
      const m = porId.get(aprendidas.get(k)!);
      if (m) { ids = contratos.filter((c) => clienteDe(c) === clienteDe(m)).map((c) => c.id); ids = [m.id, ...ids.filter((i) => i !== m.id)]; aprendida = true; }
    }
    const r = { ids, aprendida };
    cacheCand.set(k, r);
    return r;
  };
  return lancs.map((l) => {
    const doVeiculo = (l.veiculo_id ? contratoDoVeiculo.get(l.veiculo_id) : null) ?? null;
    if (!normRef(l.contrato_ref)) return { lanc: l, contractId: doVeiculo, motivo: doVeiculo ? "veiculo_no_contrato" : "outro_cliente", ambiguo: false };
    if (ehReserva(l.contrato_ref)) return { lanc: l, contractId: null, motivo: "reserva", ambiguo: false };
    const { ids, aprendida } = candidatos(l.contrato_ref);
    if (!ids.length) return { lanc: l, contractId: null, motivo: "outro_cliente", ambiguo: false };
    const motivo: Motivo = aprendida ? "referencia_aprendida" : "referencia";
    if (doVeiculo && ids.includes(doVeiculo)) return { lanc: l, contractId: doVeiculo, motivo, ambiguo: false };
    return { lanc: l, contractId: ids[0], motivo, ambiguo: ids.length > 1 };
  });
}

/** Os 12 meses (AAAA-MM) que terminam no mês informado, do mais antigo ao mais novo. */
export function ultimos12Meses(fim: string): string[] {
  const [y, m] = fim.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(y, m - 12 + i, 1)); return d.toISOString().slice(0, 7); });
}
export const periodoDosMeses = (meses: string[]) => {
  const [y, m] = meses[meses.length - 1].split("-").map(Number);
  return { inicio: `${meses[0]}-01`, fim: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
};

/** Combustível principal do contrato: o que teve mais litros (sem Arla e aditivos). */
export function produtoPrincipal(lancs: LancRepac[]): string | null {
  const t = new Map<string, number>();
  for (const l of lancs) { const p = produtoPreco(l.combustivel); if (/Arla|Aditivos|Não informado/.test(p)) continue; t.set(p, (t.get(p) ?? 0) + num(l.litros)); }
  return [...t.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export type Soma = { abastecimentos: number; litros: number; valor: number; precoMedio: number | null };
const somar = (xs: LancRepac[]): Soma => {
  let litros = 0, valor = 0;
  for (const l of xs) { litros += num(l.litros); valor += num(l.valor_total); }
  return { abastecimentos: xs.length, litros: r2(litros), valor: r2(valor), precoMedio: litros > 0 ? r3(valor / litros) : null };
};

export type LinhaMes = Soma & { mes: string; porProduto: Record<string, Soma> };
export function gastosPorMes(lancs: LancRepac[], meses: string[]): LinhaMes[] {
  return meses.map((mes) => {
    const xs = lancs.filter((l) => l.data.slice(0, 7) === mes);
    const grupos = new Map<string, LancRepac[]>();
    for (const l of xs) { const p = produtoPreco(l.combustivel); grupos.set(p, [...(grupos.get(p) ?? []), l]); }
    return { mes, ...somar(xs), porProduto: Object.fromEntries([...grupos].map(([p, g]) => [p, somar(g)])) };
  });
}
export const totalGeral = (lancs: LancRepac[]) => somar(lancs);
export function gastosPorProduto(lancs: LancRepac[]): (Soma & { produto: string })[] {
  const g = new Map<string, LancRepac[]>();
  for (const l of lancs) { const p = produtoPreco(l.combustivel); g.set(p, [...(g.get(p) ?? []), l]); }
  return [...g].map(([produto, xs]) => ({ produto, ...somar(xs) })).sort((a, b) => b.valor - a.valor);
}

export type LinhaVeiculoRepac = Soma & { placa: string; kmRodado: number | null; kml: number | null; custoKm: number | null };
export function gastosPorVeiculo(lancs: LancRepac[]): LinhaVeiculoRepac[] {
  const g = new Map<string, LancRepac[]>();
  for (const l of lancs) g.set(l.placa, [...(g.get(l.placa) ?? []), l]);
  return [...g].map(([placa, xs]) => {
    const s = somar(xs);
    const kms = xs.map((x) => x.km).filter((k): k is number => typeof k === "number" && k > 0);
    const kmRodado = kms.length >= 2 ? Math.max(...kms) - Math.min(...kms) : null;
    const ok = kmRodado != null && kmRodado > 0;
    return { placa, ...s, kmRodado, kml: ok ? r2(kmRodado / s.litros) : null, custoKm: ok ? r2(s.valor / kmRodado) : null };
  }).sort((a, b) => b.valor - a.valor);
}

export type Quinzena = { preco: number; litros: number; abastecimentos: number } | null;
export type LinhaPreco = { mes: string; q1: Quinzena; q2: Quinzena };
/** Preço médio ponderado (R$ ÷ litros) do combustível em cada quinzena (1–15 e 16–fim). */
export function historicoQuinzenal(lancs: LancRepac[], produto: string, meses: string[]): LinhaPreco[] {
  const q = (xs: LancRepac[]): Quinzena => { const s = somar(xs); return s.precoMedio == null ? null : { preco: s.precoMedio, litros: s.litros, abastecimentos: s.abastecimentos }; };
  const doProduto = lancs.filter((l) => produtoPreco(l.combustivel) === produto && num(l.litros) > 0);
  return meses.map((mes) => {
    const xs = doProduto.filter((l) => l.data.slice(0, 7) === mes);
    return { mes, q1: q(xs.filter((l) => Number(l.data.slice(8, 10)) <= 15)), q2: q(xs.filter((l) => Number(l.data.slice(8, 10)) > 15)) };
  });
}

export type PontoPreco = { rotulo: string; mes: string; quinzena: 1 | 2; preco: number; litros: number };
export function pontosDePreco(hist: LinhaPreco[]): PontoPreco[] {
  const out: PontoPreco[] = [];
  for (const h of hist) {
    if (h.q1) out.push({ rotulo: `1ª quinzena ${h.mes.slice(5)}/${h.mes.slice(0, 4)}`, mes: h.mes, quinzena: 1, preco: h.q1.preco, litros: h.q1.litros });
    if (h.q2) out.push({ rotulo: `2ª quinzena ${h.mes.slice(5)}/${h.mes.slice(0, 4)}`, mes: h.mes, quinzena: 2, preco: h.q2.preco, litros: h.q2.litros });
  }
  return out;
}

export type Comparacao = "pico" | "ultimo" | "media";
export const COMPARACAO_LABEL: Record<Comparacao, string> = {
  pico: "Maior preço do período",
  ultimo: "Preço mais recente",
  media: "Média ponderada após a base",
};
export type ParametrosRepac = {
  /** Preço base digitado (R$/L); sem ele vale a primeira quinzena com lançamentos. */
  precoBaseManual?: number | null;
  comparacao: Comparacao;
  /** Variação digitada (fração, 0,2677 = 26,77%); substitui a calculada. */
  variacaoManual?: number | null;
  /** Participação do combustível na composição do contrato (fração, 0,17 = 17%). */
  participacao: number;
};
export type Memoria = {
  precoBase: number | null; baseRotulo: string; precoComparado: number | null; comparadoRotulo: string;
  variacaoCalculada: number | null; variacao: number | null; participacao: number; impacto: number | null; manual: boolean;
};
/** Memória de cálculo: variação = comparado ÷ base − 1; impacto = variação × participação (arredondados a 0,01%). */
export function memoriaDeCalculo(pontos: PontoPreco[], p: ParametrosRepac): Memoria {
  const base = p.precoBaseManual && p.precoBaseManual > 0 ? { preco: p.precoBaseManual, rotulo: "Preço base informado", idx: -1 } : pontos[0] ? { preco: pontos[0].preco, rotulo: pontos[0].rotulo, idx: 0 } : null;
  const depois = base ? pontos.slice(base.idx + 1) : [];
  let comp: { preco: number; rotulo: string } | null = null;
  if (depois.length) {
    if (p.comparacao === "pico") { const m = depois.reduce((a, b) => (b.preco > a.preco ? b : a)); comp = { preco: m.preco, rotulo: m.rotulo }; }
    else if (p.comparacao === "ultimo") { const m = depois[depois.length - 1]; comp = { preco: m.preco, rotulo: m.rotulo }; }
    else {
      const l = depois.reduce((s, x) => s + x.litros, 0);
      const v = depois.reduce((s, x) => s + x.preco * x.litros, 0);
      if (l > 0) comp = { preco: r3(v / l), rotulo: `Média de ${depois.length} quinzena(s)` };
    }
  }
  const variacaoCalculada = base && comp ? r4(comp.preco / base.preco - 1) : null;
  const manual = p.variacaoManual != null && Number.isFinite(p.variacaoManual);
  const variacao = manual ? r4(p.variacaoManual!) : variacaoCalculada;
  return {
    precoBase: base?.preco ?? null, baseRotulo: base?.rotulo ?? "—", precoComparado: comp?.preco ?? null, comparadoRotulo: comp?.rotulo ?? "—",
    variacaoCalculada, variacao, participacao: p.participacao, impacto: variacao == null ? null : r4(variacao * p.participacao), manual,
  };
}

export type ItemContrato = { descricao: string; valor: number };
export type ItemRepactuado = ItemContrato & { novo: number; diferenca: number };
export function aplicarRepactuacao(itens: ItemContrato[], impacto: number) {
  const linhas: ItemRepactuado[] = itens.map((i) => { const novo = r2(i.valor * (1 + impacto)); return { ...i, novo, diferenca: r2(novo - i.valor) }; });
  const atual = r2(linhas.reduce((s, l) => s + l.valor, 0));
  const novo = r2(linhas.reduce((s, l) => s + l.novo, 0));
  return { linhas, atual, novo, diferencaMensal: r2(novo - atual) };
}

/** Meses de retroativo: do mês de aplicação até o mês final do relatório, inclusive. */
export function mesesRetroativos(aplicacao: string | null | undefined, fim: string): number {
  if (!aplicacao) return 0;
  const [ya, ma] = aplicacao.slice(0, 7).split("-").map(Number);
  const [yf, mf] = fim.slice(0, 7).split("-").map(Number);
  return Math.max(0, (yf - ya) * 12 + (mf - ma) + 1);
}
