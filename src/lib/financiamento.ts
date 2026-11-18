/**
 * Motor de financiamentos da frota (browser-safe, sem acesso a banco de dados).
 *
 * Fórmulas usadas — mostradas também na tela:
 *  • Juros do período (pro-rata por dias corridos, capitalização composta):
 *      J = saldo × [(1 + taxa a.a.)^(dias / dias do ano) − 1]   (ano bissexto = 366, padrão BNDES)
 *  • Operação com repasse (BNDES/FINAME): a taxa total é composta
 *      (1 + total) = (1 + repasse) × (1 + agente)
 *    Juros do repasse = saldo × [(1+repasse)^(d/b) − 1]; juros do agente = juros totais − juros do repasse.
 *  • SAC: amortização constante = financiado ÷ nº de parcelas de amortização (última absorve o arredondamento).
 *  • Price: prestação constante PMT = P·i / (1 − (1+i)^−n), i mensal equivalente; amortização = PMT − juros.
 *  • Saldo após a parcela = saldo anterior − amortização.
 *  • CET = taxa interna de retorno anual do fluxo completo (liberado − custos iniciais × pagamentos nas datas reais, base 365).
 */

export type Sistema = "SAC" | "PRICE";
export type StatusParcela = "a_vencer" | "paga" | "vencida" | "parcial" | "renegociada";
export type Conciliacao = "conciliado" | "ajuste" | "divergente" | "pendente";

export const STATUS_PARCELA_LABEL: Record<StatusParcela, string> = { a_vencer: "A vencer", paga: "Paga", vencida: "Vencida", parcial: "Parcialmente paga", renegociada: "Renegociada" };
export const CONCILIACAO_LABEL: Record<Conciliacao, string> = { conciliado: "Conciliado", ajuste: "Conciliado com ajuste", divergente: "Divergente", pendente: "Sem pagamento" };
export const SISTEMA_LABEL: Record<Sistema, string> = { SAC: "SAC — amortização constante", PRICE: "Price — prestação constante" };

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ───────────────────────────── datas ─────────────────────────────
const DIA = 86_400_000;
const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DIA);
export const somaDias = (iso: string, n: number) => fromUtc(toUtc(iso) + n * DIA);
export function somaMeses(iso: string, n: number, dia?: number) {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  const ult = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  const d = Math.min(dia ?? +iso.slice(8, 10), ult);
  return `${yy}-${String(mm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function pascoa(ano: number) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
const cacheFeriados = new Map<number, Set<string>>();
/** Feriados nacionais bancários (fixos + Carnaval, Sexta-feira Santa e Corpus Christi). */
export function feriadosNacionais(ano: number): Set<string> {
  const c = cacheFeriados.get(ano);
  if (c) return c;
  const fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25", ...(ano >= 2024 ? ["11-20"] : [])].map((d) => `${ano}-${d}`);
  const p = pascoa(ano);
  const s = new Set([...fixos, somaDias(p, -48), somaDias(p, -47), somaDias(p, -2), somaDias(p, 60)]);
  cacheFeriados.set(ano, s);
  return s;
}
export function ehDiaUtil(iso: string) {
  const w = new Date(toUtc(iso)).getUTCDay();
  return w !== 0 && w !== 6 && !feriadosNacionais(+iso.slice(0, 4)).has(iso);
}
/** Vencimento em sábado, domingo ou feriado passa para o primeiro dia útil seguinte. */
export function proximoDiaUtil(iso: string) {
  let d = iso;
  while (!ehDiaUtil(d)) d = somaDias(d, 1);
  return d;
}

export type PlanoDatas = {
  primeiroEncargo: string | null; // 1º vencimento só de juros (carência); null = sem carência com juros
  periodicidadeEncargoMeses: number; // de quantos em quantos meses vencem os juros na carência
  primeiraAmortizacao: string;
  nAmortizacoes: number;
  periodicidadeAmortizacaoMeses?: number;
  diaVencimento?: number;
};
/** Datas dos vencimentos (encargos da carência + amortizações), já ajustadas para dia útil. */
export function gerarDatas(p: PlanoDatas): { vencimento: string; tipo: "encargo" | "amortizacao" }[] {
  const dia = p.diaVencimento ?? +p.primeiraAmortizacao.slice(8, 10);
  const out: { vencimento: string; tipo: "encargo" | "amortizacao" }[] = [];
  if (p.primeiroEncargo) {
    for (let k = 0; ; k++) {
      const d = somaMeses(p.primeiroEncargo, k * p.periodicidadeEncargoMeses, dia);
      if (d >= p.primeiraAmortizacao) break;
      out.push({ vencimento: proximoDiaUtil(d), tipo: "encargo" });
      if (k > 120) break;
    }
  }
  for (let k = 0; k < p.nAmortizacoes; k++) out.push({ vencimento: proximoDiaUtil(somaMeses(p.primeiraAmortizacao, k * (p.periodicidadeAmortizacaoMeses ?? 1), dia)), tipo: "amortizacao" });
  return out;
}

// ───────────────────────────── juros ─────────────────────────────
/** base: 365/360 dias fixos ou "act" (dias corridos ÷ dias do ano de cada dia — ano bissexto conta 366, como o BNDES). */
export type Taxas = { agenteAa: number; repasseAa?: number | null; base?: number | "act" };
const anoBissexto = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Fração de ano entre duas datas. */
export function fracaoAno(ini: string, fim: string, base: number | "act" = "act"): number {
  const dias = diasEntre(ini, fim);
  if (base !== "act") return dias / base;
  let f = 0, d = ini;
  while (d < fim) {
    const y = +d.slice(0, 4);
    const fimAno = `${y + 1}-01-01` < fim ? `${y + 1}-01-01` : fim;
    f += diasEntre(d, fimAno) / (anoBissexto(y) ? 366 : 365);
    d = fimAno;
  }
  return f;
}
/** Taxa total composta: (1 + repasse) × (1 + agente) − 1. */
export const taxaTotalAa = (t: Taxas) => (1 + (t.repasseAa ?? 0)) * (1 + t.agenteAa) - 1;
export const taxaMensal = (aa: number) => Math.pow(1 + aa, 1 / 12) - 1;
export const taxaAnualDeMensal = (am: number) => Math.pow(1 + am, 12) - 1;

/** Juros de um período (de `ini` até `fim`) por dias corridos, separados por credor. */
export function jurosPeriodo(saldo: number, ini: string, fim: string, t: Taxas) {
  const f = fracaoAno(ini, fim, t.base ?? "act");
  if (saldo <= 0 || f <= 0) return { repasse: 0, agente: 0, total: 0 };
  const total = r2(saldo * (Math.pow(1 + taxaTotalAa(t), f) - 1));
  const repasse = t.repasseAa ? r2(saldo * (Math.pow(1 + t.repasseAa, f) - 1)) : 0;
  return { repasse, agente: r2(total - repasse), total };
}

// ─────────────────────────── cronograma ───────────────────────────
export type ParcelaCalc = {
  numero: number;
  vencimento: string;
  tipo: "encargo" | "amortizacao";
  dias: number;
  saldoInicial: number;
  principal: number;
  jurosAgente: number;
  jurosRepasse: number;
  juros: number;
  total: number;
  saldoApos: number;
};

export type ParamsCronograma = {
  valorFinanciado: number;
  dataLiberacao: string;
  sistema: Sistema;
  taxas: Taxas;
  /** Vencimentos na ordem; se omitido, gerados por `plano`. */
  datas?: { vencimento: string; tipo: "encargo" | "amortizacao" }[];
  plano?: PlanoDatas;
};

/** Meses entre duas datas como os bancos contam: meses de calendário inteiros + dias restantes ÷ 30. */
export function mesesEntre(ini: string, fim: string): number {
  let m = (+fim.slice(0, 4) - +ini.slice(0, 4)) * 12 + (+fim.slice(5, 7) - +ini.slice(5, 7));
  if (+fim.slice(8, 10) < +ini.slice(8, 10)) m--;
  const base = somaMeses(ini, m, +ini.slice(8, 10));
  return m + diasEntre(base, fim) / 30;
}

/**
 * Prestação constante (Price): valor presente das prestações à taxa mensal equivalente, contando o 1º período pelos
 * meses reais desde a liberação (ou último encargo, que paga só juros) — uma carência de 86 dias já entra na parcela,
 * como o banco calcula. Os demais períodos valem a periodicidade (1 mês), sem o ajuste de dia útil.
 */
export function prestacaoPrice(valor: number, liberacao: string, datas: { vencimento: string; tipo: "encargo" | "amortizacao" }[], taxas: Taxas, periodicidadeMeses = 1): number {
  const am = datas.filter((d) => d.tipo === "amortizacao").map((d) => d.vencimento);
  if (!am.length) return 0;
  const inicio = [liberacao, ...datas.filter((d) => d.tipo === "encargo" && d.vencimento < am[0]).map((d) => d.vencimento)].at(-1)!;
  const i = taxaMensal(taxaTotalAa(taxas));
  if (i <= 0) return r2(valor / am.length);
  const m1 = Math.max(0, mesesEntre(inicio, am[0]));
  let soma = 0;
  for (let k = 0; k < am.length; k++) soma += Math.pow(1 + i, -(m1 + k * periodicidadeMeses));
  return r2(valor / soma);
}

/** Gera o cronograma completo. Saldo final fecha em zero: a última amortização absorve o arredondamento. */
export function gerarCronograma(p: ParamsCronograma): ParcelaCalc[] {
  const datas = p.datas ?? (p.plano ? gerarDatas(p.plano) : []);
  const nAm = datas.filter((d) => d.tipo === "amortizacao").length;
  if (!nAm || p.valorFinanciado <= 0) return [];
  const amortSac = r2(p.valorFinanciado / nAm);
  const pmt = prestacaoPrice(p.valorFinanciado, p.dataLiberacao, datas, p.taxas);
  let saldo = p.valorFinanciado, anterior = p.dataLiberacao, feitas = 0;
  return datas.map((d, idx) => {
    const dias = diasEntre(anterior, d.vencimento);
    const j = jurosPeriodo(saldo, anterior, d.vencimento, p.taxas);
    let principal = 0;
    if (d.tipo === "amortizacao") {
      feitas++;
      // Price com 1º período longo: juros maiores que a prestação são incorporados ao saldo (amortização negativa).
      principal = feitas === nAm ? saldo : p.sistema === "SAC" ? amortSac : r2(pmt - j.total);
      principal = r2(Math.min(principal, saldo));
    }
    const linha: ParcelaCalc = {
      numero: idx + 1, vencimento: d.vencimento, tipo: d.tipo, dias, saldoInicial: r2(saldo), principal,
      jurosAgente: j.agente, jurosRepasse: j.repasse, juros: j.total, total: r2(principal + j.total), saldoApos: r2(saldo - principal),
    };
    saldo = r2(saldo - principal);
    anterior = d.vencimento;
    return linha;
  });
}

// ───────────────────────── contrato e parcelas ─────────────────────────
export type Parcela = {
  numero: number;
  vencimento: string;
  principal: number;
  jurosAgente: number;
  jurosRepasse: number;
  juros: number;
  encargos?: number;
  total: number;
  saldoApos?: number | null;
  status: StatusParcela;
  dataPagamento?: string | null;
  valorPago?: number | null; // soma dos pagamentos vinculados (pode haver mais de um)
  multiplasAmortizacoes?: boolean;
};

export type Contrato = {
  id: string;
  numero: string;
  credor: string;
  valorFinanciado: number;
  valorBem?: number | null;
  entrada?: number | null;
  dataLiberacao: string | null;
  /** Data de emissão da CCB: início do cálculo quando o documento não traz a data de liberação. */
  dataEmissao?: string | null;
  taxas: Taxas;
  taxaTotalInformada?: number | null; // taxa total declarada (contrato/extrato), para conferir a composição
  iof?: number | null;
  tac?: number | null;
  tarifas?: number | null;
  seguros?: number | null;
  sistema: Sistema;
  qtdParcelas?: number | null;
  carenciaMeses?: number | null;
  amortizacaoMeses?: number | null;
  indexador?: string | null;
  saldoBanco?: number | null;
  saldoBancoEm?: string | null;
  parcelas: Parcela[];
};

/** Status efetivo na data: parcela não paga com vencimento passado fica vencida. */
export function statusNaData(p: Parcela, hoje: string): StatusParcela {
  if (p.status === "paga" || p.status === "renegociada") return p.status;
  const pago = p.valorPago ?? 0;
  if (pago > 0 && pago < p.total - 0.01) return "parcial";
  if (pago >= p.total - 0.01 && pago > 0) return "paga";
  return p.vencimento < hoje ? "vencida" : "a_vencer";
}
const quitada = (p: Parcela, hoje: string) => { const s = statusNaData(p, hoje); return s === "paga" || s === "renegociada"; };

/** Início do cálculo de juros: liberação; sem ela, a emissão da CCB. */
export const inicioContrato = (c: Pick<Contrato, "dataLiberacao" | "dataEmissao">) => c.dataLiberacao ?? c.dataEmissao ?? null;
/** Contrato sem nenhum extrato nem pagamento registrado (só a CCB foi importada). */
export const semRegistroPagamento = (c: Pick<Contrato, "saldoBancoEm" | "parcelas">) =>
  !c.saldoBancoEm && !c.parcelas.some((p) => p.status === "paga" || (p.valorPago ?? 0) > 0);
/**
 * Parcela vencida sem informação do banco: venceu depois do último extrato ou o contrato ainda não tem extrato.
 * Não é atraso — fica "a confirmar" e o saldo presume que foi paga conforme o cronograma.
 */
export function aConfirmarNaData(c: Pick<Contrato, "saldoBancoEm" | "parcelas">, p: Parcela, data: string, semRegistro = semRegistroPagamento(c)) {
  if (quitada(p, data) || p.vencimento >= data || (p.valorPago ?? 0) > 0) return false;
  return c.saldoBancoEm ? p.vencimento > c.saldoBancoEm : semRegistro;
}

/**
 * Saldo devedor calculado na data: principal ainda não amortizado + juros das parcelas vencidas e não pagas
 * + juros pro-rata desde o último vencimento (ou liberação) até a data. É o valor para quitar hoje.
 */
export function saldoDevedor(c: Contrato, data: string) {
  const ord = [...c.parcelas].sort((a, b) => a.numero - b.numero);
  const semRegistro = semRegistroPagamento(c);
  const presumidas = ord.filter((p) => aConfirmarNaData(c, p, data, semRegistro));
  const aberta = (p: Parcela) => !quitada(p, data) && !presumidas.includes(p);
  const principalAberto = r2(ord.filter(aberta).reduce((s, p) => s + p.principal, 0));
  const jurosVencidos = r2(ord.filter((p) => p.vencimento <= data && aberta(p)).reduce((s, p) => s + p.juros, 0));
  const ultimo = ord.filter((p) => p.vencimento <= data).at(-1)?.vencimento ?? inicioContrato(c) ?? data;
  const principalAVencer = r2(ord.filter((p) => p.vencimento > data).reduce((s, p) => s + p.principal, 0));
  const jurosCorridos = ultimo < data ? jurosPeriodo(principalAVencer, ultimo, data, c.taxas).total : 0;
  return { principal: principalAberto, jurosVencidos, jurosCorridos, total: r2(principalAberto + jurosVencidos + jurosCorridos), presumidas: presumidas.length };
}

export type ChecagemCronograma = { somaPrincipal: number; residual: number; fecha: boolean; tolerancia: number };
/** O cronograma deve amortizar exatamente o valor financiado (saldo final zero dentro da tolerância). */
export function checarFechamento(valorFinanciado: number, parcelas: { principal: number }[], tolerancia = 0.05): ChecagemCronograma {
  const somaPrincipal = r2(parcelas.reduce((s, p) => s + p.principal, 0));
  const residual = r2(valorFinanciado - somaPrincipal);
  return { somaPrincipal, residual, fecha: Math.abs(residual) <= tolerancia, tolerancia };
}

/** Compara parcela a parcela os juros do banco com os recalculados pelo sistema. */
export function compararJuros(c: Contrato, tolerancia = 1): { numero: number; banco: number; calculado: number; diferenca: number; ok: boolean }[] {
  const inicio = inicioContrato(c);
  if (!inicio) return [];
  const ord = [...c.parcelas].sort((a, b) => a.numero - b.numero);
  let saldo = c.valorFinanciado, anterior = inicio;
  return ord.map((p) => {
    const calc = jurosPeriodo(saldo, anterior, p.vencimento, c.taxas).total;
    saldo = r2(saldo - p.principal);
    anterior = p.vencimento;
    const diferenca = r2(p.juros - calc);
    // Bancos arredondam fatores diários; aceita o maior entre a tolerância e 0,02% dos juros.
    const lim = Math.max(tolerancia, p.juros * 0.0002);
    return { numero: p.numero, banco: p.juros, calculado: calc, diferenca, ok: Math.abs(diferenca) <= lim };
  });
}

// ─────────────────────────────── CET ───────────────────────────────
/** TIR anual (base 365) de fluxos datados. Retorna null quando não converge. */
export function xirr(fluxos: { data: string; valor: number }[]): number | null {
  if (fluxos.length < 2) return null;
  const t0 = fluxos[0].data;
  const f = (r: number) => fluxos.reduce((s, x) => s + x.valor / Math.pow(1 + r, diasEntre(t0, x.data) / 365), 0);
  let lo = -0.99, hi = 10;
  let flo = f(lo), fhi = f(hi);
  if (Number.isNaN(flo) || Number.isNaN(fhi) || flo * fhi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (Math.abs(fm) < 1e-6) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

/** Custos pagos na contratação (reduzem o dinheiro liberado e entram no CET). */
export const custosIniciais = (c: Contrato) => r2((c.iof ?? 0) + (c.tac ?? 0) + (c.tarifas ?? 0) + (c.seguros ?? 0));

/** CET anual: liberado − custos iniciais na liberação × parcelas (pagas pelo valor liquidado). */
export function cet(c: Contrato): number | null {
  const inicio = inicioContrato(c);
  if (!inicio || !c.parcelas.length) return null;
  const fluxos = [{ data: inicio, valor: c.valorFinanciado - custosIniciais(c) }];
  for (const p of [...c.parcelas].sort((a, b) => a.numero - b.numero)) {
    const v = p.status === "paga" && p.valorPago ? p.valorPago : p.total;
    fluxos.push({ data: p.dataPagamento && p.status === "paga" ? p.dataPagamento : p.vencimento, valor: -v });
  }
  return xirr(fluxos);
}

// ───────────────────────────── resumo ─────────────────────────────
export type ResumoContrato = {
  saldo: ReturnType<typeof saldoDevedor>;
  saldoBanco: number | null;
  diferencaBanco: number | null;
  encargosDiluidos: number | null;
  encargosDiluidosPct: number | null;
  totalPago: number;
  jurosPagos: number;
  principalAmortizado: number;
  pctAmortizado: number;
  jurosPrevistos: number;
  pctJurosIncorridos: number;
  parcelasRestantes: number;
  proximo: Parcela | null;
  desembolso: { m12: number; m24: number; m36: number; ate_fim: number };
  cet: number | null;
  taxaTotal: number;
  exposicaoResidual: number | null; // saldo ÷ valor do bem
  emAtraso: { parcelas: number; valor: number; diasMedios: number };
  /** Vencidas depois da data do último extrato e sem pagamento registrado: o banco ainda não confirmou se foram pagas. */
  aConfirmar: { parcelas: number; valor: number };
  vencimentoFinal: string | null;
};

export function resumoContrato(c: Contrato, hoje: string): ResumoContrato {
  const ord = [...c.parcelas].sort((a, b) => a.numero - b.numero);
  const pagas = ord.filter((p) => quitada(p, hoje));
  const abertas = ord.filter((p) => !quitada(p, hoje));
  const saldo = saldoDevedor(c, hoje);
  const totalPago = r2(ord.reduce((s, p) => s + (p.valorPago ?? 0), 0));
  const jurosPagos = r2(pagas.reduce((s, p) => s + p.juros, 0));
  const principalAmortizado = r2(pagas.reduce((s, p) => s + p.principal, 0));
  const jurosPrevistos = r2(ord.reduce((s, p) => s + p.juros, 0));
  const ate = (meses: number) => { const lim = somaMeses(hoje, meses); return r2(abertas.filter((p) => p.vencimento <= lim).reduce((s, p) => s + p.total, 0)); };
  const semRegistro = semRegistroPagamento(c);
  const aposExtrato = (p: Parcela) => aConfirmarNaData(c, p, hoje, semRegistro);
  const vencidas = abertas.filter((p) => p.vencimento < hoje && !aposExtrato(p));
  const aConfirmar = abertas.filter((p) => aposExtrato(p));
  const valorBemLiq = c.valorBem != null ? c.valorBem - (c.entrada ?? 0) : null;
  const encargosDiluidos = valorBemLiq != null ? r2(c.valorFinanciado - valorBemLiq) : null;
  return {
    saldo,
    saldoBanco: c.saldoBanco ?? null,
    diferencaBanco: c.saldoBanco != null ? r2(saldoDevedor(c, c.saldoBancoEm ?? hoje).total - c.saldoBanco) : null,
    encargosDiluidos,
    encargosDiluidosPct: encargosDiluidos != null && valorBemLiq ? encargosDiluidos / valorBemLiq : null,
    totalPago, jurosPagos, principalAmortizado,
    pctAmortizado: c.valorFinanciado ? principalAmortizado / c.valorFinanciado : 0,
    jurosPrevistos,
    pctJurosIncorridos: jurosPrevistos ? jurosPagos / jurosPrevistos : 0,
    parcelasRestantes: abertas.length - aConfirmar.length,
    proximo: abertas.find((p) => p.vencimento >= hoje) ?? abertas[0] ?? null,
    desembolso: { m12: ate(12), m24: ate(24), m36: ate(36), ate_fim: r2(abertas.reduce((s, p) => s + p.total, 0)) },
    cet: cet(c),
    taxaTotal: taxaTotalAa(c.taxas),
    exposicaoResidual: c.valorBem ? saldo.total / c.valorBem : null,
    emAtraso: {
      parcelas: vencidas.length,
      valor: r2(vencidas.reduce((s, p) => s + p.total - (p.valorPago ?? 0), 0)),
      diasMedios: vencidas.length ? vencidas.reduce((s, p) => s + diasEntre(p.vencimento, hoje), 0) / vencidas.length : 0,
    },
    aConfirmar: { parcelas: aConfirmar.length, valor: r2(aConfirmar.reduce((s, p) => s + p.total, 0)) },
    vencimentoFinal: ord.at(-1)?.vencimento ?? null,
  };
}

/** Juros que "correram" (provisão por competência) × juros efetivamente pagos entre duas datas. */
export function jurosProvisionadosXPagos(c: Contrato, ini: string, fim: string) {
  const ord = [...c.parcelas].sort((a, b) => a.numero - b.numero);
  let anterior = inicioContrato(c) ?? ord[0]?.vencimento ?? ini, provisionado = 0, pago = 0;
  for (const p of ord) {
    const dias = diasEntre(anterior, p.vencimento);
    const a = anterior > ini ? anterior : ini, b = p.vencimento < fim ? p.vencimento : fim;
    const sobre = Math.max(0, diasEntre(a, b));
    if (dias > 0 && sobre > 0) provisionado += (p.juros * sobre) / dias;
    if (p.status === "paga" && (p.dataPagamento ?? p.vencimento) >= ini && (p.dataPagamento ?? p.vencimento) <= fim) pago += p.juros;
    anterior = p.vencimento;
  }
  return { provisionado: r2(provisionado), pago: r2(pago), desvio: r2(pago - provisionado) };
}

// ─────────────────────────── conciliação ───────────────────────────
export type Tolerancias = { valor: number; pctAjuste: number; dias: number; arredondamento: number };
export const TOLERANCIAS_PADRAO: Tolerancias = { valor: 1, pctAjuste: 0.02, dias: 3, arredondamento: 0.05 };

export type ResultadoConciliacao = { faixa: Conciliacao; diferenca: number; atrasoDias: number; motivo: string };
/**
 * Casa a parcela com os pagamentos dela (contrato + número + vencimento):
 *  conciliado = diferença ≤ tolerância de valor e atraso ≤ tolerância de dias;
 *  com ajuste = diferença até o % de ajuste (atualização de encargos, mora) ou atraso maior;
 *  divergente = acima disso.
 */
export function conciliarParcela(p: { total: number; vencimento: string }, pagamentos: { data: string; valor: number }[], tol: Tolerancias = TOLERANCIAS_PADRAO): ResultadoConciliacao {
  if (!pagamentos.length) return { faixa: "pendente", diferenca: -p.total, atrasoDias: 0, motivo: "Nenhum pagamento vinculado." };
  const pago = r2(pagamentos.reduce((s, x) => s + x.valor, 0));
  const ultima = pagamentos.map((x) => x.data).sort().at(-1)!;
  const atrasoDias = Math.max(0, diasEntre(p.vencimento, ultima));
  const diferenca = r2(pago - p.total);
  const abs = Math.abs(diferenca);
  if (abs <= tol.valor && atrasoDias <= tol.dias) return { faixa: "conciliado", diferenca, atrasoDias, motivo: "Valor e data dentro da tolerância." };
  if (abs <= Math.max(tol.valor, p.total * tol.pctAjuste)) {
    const m = diferenca > 0 ? `Pago ${fmt(abs)} a mais — provável atualização de encargos${atrasoDias ? ` / mora de ${atrasoDias} dia(s)` : ""}.` : abs > tol.valor ? `Pago ${fmt(abs)} a menos.` : `Pago com ${atrasoDias} dia(s) de atraso.`;
    return { faixa: "ajuste", diferenca, atrasoDias, motivo: m };
  }
  return { faixa: "divergente", diferenca, atrasoDias, motivo: diferenca > 0 ? `Pago ${fmt(abs)} a mais que o devido — pode ser amortização extraordinária ou tarifa.` : `Pago ${fmt(abs)} a menos que o devido.` };
}
const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type TipoDivergencia = "valor_pago" | "juros_calculo" | "saldo_residual" | "saldo_banco" | "taxa" | "tarifa_nao_prevista" | "prazo_parcelas" | "sem_ativo" | "pagamento_sem_parcela";
export const DIVERGENCIA_LABEL: Record<TipoDivergencia, string> = {
  valor_pago: "Valor pago diferente do devido",
  juros_calculo: "Juros do banco ≠ juros recalculados",
  saldo_residual: "Cronograma não fecha em zero",
  saldo_banco: "Saldo do banco ≠ saldo calculado",
  taxa: "Taxa do contrato ≠ taxa do extrato",
  tarifa_nao_prevista: "Tarifa não prevista no contrato",
  prazo_parcelas: "Carência/prazo não fecha com as parcelas",
  sem_ativo: "Contrato sem ativo completo (NF, chassi, placa)",
  pagamento_sem_parcela: "Pagamento sem parcela correspondente",
};
export type AcaoDivergencia = "vincular" | "amortizacao_extra" | "tarifa" | "aceitar_ajuste" | "corrigir_cadastro" | "ignorar";
export const ACAO_LABEL: Record<AcaoDivergencia, string> = {
  vincular: "Vincular manualmente",
  amortizacao_extra: "Registrar amortização extraordinária",
  tarifa: "Marcar como tarifa",
  aceitar_ajuste: "Aceitar diferença (encargos/mora)",
  corrigir_cadastro: "Corrigir cadastro do contrato",
  ignorar: "Ignorar com justificativa",
};
const ACAO_PADRAO: Record<TipoDivergencia, AcaoDivergencia> = {
  valor_pago: "aceitar_ajuste", juros_calculo: "aceitar_ajuste", saldo_residual: "corrigir_cadastro", saldo_banco: "aceitar_ajuste",
  taxa: "corrigir_cadastro", tarifa_nao_prevista: "tarifa", prazo_parcelas: "corrigir_cadastro", sem_ativo: "corrigir_cadastro", pagamento_sem_parcela: "vincular",
};

export type DivergenciaNova = { tipo: TipoDivergencia; parcela: number | null; esperado: number | null; encontrado: number | null; tolerancia: number | null; motivo: string; acaoSugerida: AcaoDivergencia };

/** Recomenda a ação mais usada em casos já resolvidos do mesmo tipo (mesmo banco primeiro); senão a ação padrão. */
export function recomendarAcao(tipo: TipoDivergencia, credor: string | null, resolvidas: { tipo: string; credor: string | null; acao: string | null }[]) {
  const contar = (lista: typeof resolvidas) => {
    const m = new Map<string, number>();
    for (const r of lista) if (r.tipo === tipo && r.acao && r.acao !== "ignorar") m.set(r.acao, (m.get(r.acao) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  };
  const doBanco = contar(resolvidas.filter((r) => r.credor === credor));
  const geral = contar(resolvidas);
  const top = doBanco ?? geral;
  if (top) return { acao: top[0] as AcaoDivergencia, base: `${top[1]} caso(s) parecido(s) resolvido(s) assim${doBanco ? ` neste banco` : ""}.` };
  return { acao: ACAO_PADRAO[tipo], base: "Ação padrão para este tipo (ainda sem histórico)." };
}

/** Anomalias objetivas de um contrato — base da fila de divergências e dos alertas. */
export function detectarAnomalias(c: Contrato & { ativoCompleto: boolean; tarifasExtrato?: number | null; taxaExtrato?: number | null }, tol: Tolerancias = TOLERANCIAS_PADRAO): DivergenciaNova[] {
  const out: DivergenciaNova[] = [];
  const nova = (tipo: TipoDivergencia, parcela: number | null, esperado: number | null, encontrado: number | null, tolerancia: number | null, motivo: string) =>
    out.push({ tipo, parcela, esperado, encontrado, tolerancia, motivo, acaoSugerida: ACAO_PADRAO[tipo] });
  if (c.parcelas.length) {
    const f = checarFechamento(c.valorFinanciado, c.parcelas, tol.arredondamento);
    if (!f.fecha) nova("saldo_residual", null, c.valorFinanciado, f.somaPrincipal, tol.arredondamento, `As amortizações somam ${fmt(f.somaPrincipal)}; sobra ${fmt(f.residual)} de saldo.`);
    if (c.qtdParcelas && c.qtdParcelas !== c.parcelas.length) nova("prazo_parcelas", null, c.qtdParcelas, c.parcelas.length, 0, `Contrato prevê ${c.qtdParcelas} parcelas; o cronograma tem ${c.parcelas.length}.`);
    const nAm = c.parcelas.filter((p) => p.principal !== 0).length; // Price com carência longa pode ter a 1ª amortização negativa
    if (c.amortizacaoMeses && nAm && c.amortizacaoMeses !== nAm) nova("prazo_parcelas", null, c.amortizacaoMeses, nAm, 0, `Prazo de amortização de ${c.amortizacaoMeses} meses, mas ${nAm} parcelas amortizam principal.`);
    for (const j of compararJuros(c, Math.max(2, tol.valor))) if (!j.ok) nova("juros_calculo", j.numero, j.calculado, j.banco, tol.valor, `Parcela ${j.numero}: banco cobra ${fmt(j.banco)} de juros; pela taxa do contrato seriam ${fmt(j.calculado)}.`);
    for (const p of c.parcelas) {
      if (!(p.valorPago && p.valorPago > 0)) continue;
      const r = conciliarParcela(p, [{ data: p.dataPagamento ?? p.vencimento, valor: p.valorPago }], tol);
      if (r.faixa === "divergente") nova("valor_pago", p.numero, p.total, p.valorPago, tol.valor, `Parcela ${p.numero}: ${r.motivo}`);
    }
  }
  const informada = c.taxaExtrato ?? c.taxaTotalInformada;
  if (informada != null && Math.abs(informada - taxaTotalAa(c.taxas)) > 0.0005) nova("taxa", null, taxaTotalAa(c.taxas), informada, 0.0005, `Taxa composta do contrato ${(taxaTotalAa(c.taxas) * 100).toFixed(4)}% a.a.; informada ${(informada * 100).toFixed(4)}% a.a.`);
  if ((c.tarifasExtrato ?? 0) > 0 && !(c.tarifas ?? 0) && !(c.tac ?? 0)) nova("tarifa_nao_prevista", null, 0, c.tarifasExtrato ?? 0, 0, `O extrato cobra ${fmt(c.tarifasExtrato ?? 0)} de tarifas que o contrato não prevê.`);
  if (c.saldoBanco != null && c.saldoBancoEm && c.parcelas.length) {
    const calc = saldoDevedor(c, c.saldoBancoEm).total;
    const tolSaldo = Math.max(tol.valor, c.saldoBanco * 0.0005);
    if (Math.abs(calc - c.saldoBanco) > tolSaldo) nova("saldo_banco", null, calc, c.saldoBanco, tolSaldo, `Em ${c.saldoBancoEm} o banco informa ${fmt(c.saldoBanco)}; o calculado é ${fmt(calc)}.`);
  }
  if (!c.ativoCompleto) nova("sem_ativo", null, null, null, null, "Falta vincular o bem com nota fiscal, chassi e placa.");
  return out;
}

// ─────────────────────────── simulação ───────────────────────────
export type ModoSimulacao = "reduzir_prazo" | "reduzir_parcela" | "quitacao";
export const MODO_LABEL: Record<ModoSimulacao, string> = { reduzir_prazo: "Reduzir prazo", reduzir_parcela: "Reduzir parcela", quitacao: "Quitação total" };

export type Simulacao = {
  modo: ModoSimulacao;
  data: string;
  valorAporte: number;
  saldoNaData: number;
  jurosFuturosAntes: number;
  jurosFuturosDepois: number;
  economia: number;
  parcelasAntes: number;
  parcelasDepois: number;
  novaParcelaMedia: number;
  fluxo: ParcelaCalc[];
};

/**
 * Amortização extraordinária na data (sobre o principal a vencer) ou quitação total.
 * Recalcula os juros das parcelas restantes pelas mesmas datas e taxas do contrato.
 */
export function simular(c: Contrato, data: string, valor: number, modo: ModoSimulacao): Simulacao {
  const futuras = [...c.parcelas].filter((p) => p.vencimento > data && p.status !== "paga").sort((a, b) => a.numero - b.numero);
  const saldo = saldoDevedor(c, data);
  const principalFut = r2(futuras.reduce((s, p) => s + p.principal, 0));
  const jurosAntes = r2(futuras.reduce((s, p) => s + p.juros, 0));
  const base = { modo, data, saldoNaData: saldo.total, jurosFuturosAntes: jurosAntes, parcelasAntes: futuras.length };
  if (modo === "quitacao" || valor >= principalFut) {
    // Quitando hoje paga só os juros corridos até a data.
    const economia = r2(jurosAntes - saldo.jurosCorridos);
    return { ...base, valorAporte: saldo.total, jurosFuturosDepois: 0, economia, parcelasDepois: 0, novaParcelaMedia: 0, fluxo: [] };
  }
  const aporte = Math.max(0, Math.min(valor, principalFut));
  const novoPrincipal = r2(principalFut - aporte);
  let principais: number[];
  if (modo === "reduzir_parcela") {
    const fator = novoPrincipal / principalFut;
    principais = futuras.map((p) => r2(p.principal * fator));
  } else {
    // Mantém as amortizações e corta do fim.
    principais = [];
    let resto = novoPrincipal;
    for (const p of futuras) { const v = r2(Math.min(p.principal, resto)); principais.push(v); resto = r2(resto - v); }
  }
  const soma = r2(principais.reduce((s, v) => s + v, 0));
  const ultimoComPrincipal = principais.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0).at(-1);
  if (ultimoComPrincipal != null) principais[ultimoComPrincipal] = r2(principais[ultimoComPrincipal] + novoPrincipal - soma);
  let s = novoPrincipal, anterior = data;
  const fluxo: ParcelaCalc[] = [];
  futuras.forEach((p, i) => {
    if (s <= 0.004) return;
    const dias = diasEntre(anterior, p.vencimento);
    const j = jurosPeriodo(s, anterior, p.vencimento, c.taxas);
    const pr = r2(Math.min(principais[i], s));
    fluxo.push({ numero: p.numero, vencimento: p.vencimento, tipo: pr > 0 ? "amortizacao" : "encargo", dias, saldoInicial: s, principal: pr, jurosAgente: j.agente, jurosRepasse: j.repasse, juros: j.total, total: r2(pr + j.total), saldoApos: r2(s - pr) });
    s = r2(s - pr);
    anterior = p.vencimento;
  });
  // Juros já corridos até a data continuam devidos na próxima parcela.
  if (fluxo[0]) { fluxo[0].juros = r2(fluxo[0].juros + saldo.jurosCorridos); fluxo[0].total = r2(fluxo[0].principal + fluxo[0].juros); }
  const jurosDepois = r2(fluxo.reduce((t, p) => t + p.juros, 0));
  return {
    ...base, valorAporte: r2(aporte), jurosFuturosDepois: jurosDepois, economia: r2(jurosAntes - jurosDepois), parcelasDepois: fluxo.length,
    novaParcelaMedia: fluxo.length ? r2(fluxo.reduce((t, p) => t + p.total, 0) / fluxo.length) : 0, fluxo,
  };
}

// ─────────────────────────── carteira ───────────────────────────
export type ContratoCarteira = Contrato & {
  tipoAtivo: string | null;
  empresa: string | null;
  ativoCompleto: boolean;
  liberacaoAte1aImportacaoDias?: number | null;
  camposObrigatorios: { preenchidos: number; total: number };
  divergenciasAbertas: number;
  parcelasConciliadas: number;
  parcelasComPagamento: number;
};

export function indicadoresCarteira(cs: ContratoCarteira[], hoje: string) {
  const linhas = cs.map((c) => ({ c, r: resumoContrato(c, hoje) }));
  const ativos = linhas.filter((l) => l.r.saldo.total > 0.01);
  const total = r2(ativos.reduce((s, l) => s + l.r.saldo.total, 0));
  const agrupar = (k: (c: ContratoCarteira) => string) => {
    const m = new Map<string, number>();
    for (const l of ativos) m.set(k(l.c), (m.get(k(l.c)) ?? 0) + l.r.saldo.total);
    return [...m.entries()].map(([chave, valor]) => ({ chave, valor: r2(valor), pct: total ? valor / total : 0 })).sort((a, b) => b.valor - a.valor);
  };
  const pondera = (f: (l: (typeof ativos)[number]) => number | null) => {
    const v = ativos.filter((l) => f(l) != null);
    const peso = v.reduce((s, l) => s + l.r.saldo.total, 0);
    return peso ? v.reduce((s, l) => s + (f(l) as number) * l.r.saldo.total, 0) / peso : null;
  };
  const prazoMeses = (l: (typeof ativos)[number]) => (l.r.vencimentoFinal ? Math.max(0, diasEntre(hoje, l.r.vencimentoFinal)) / 30.4375 : null);
  // Duration de Macaulay (anos) descontada pela taxa de cada contrato.
  let pvTotal = 0, pvT = 0;
  for (const l of ativos) {
    const taxa = l.r.cet ?? l.r.taxaTotal;
    for (const p of l.c.parcelas) {
      if (p.vencimento <= hoje || p.status === "paga") continue;
      const t = diasEntre(hoje, p.vencimento) / 365;
      const pv = p.total / Math.pow(1 + taxa, t);
      pvTotal += pv; pvT += pv * t;
    }
  }
  const todasParcelas = cs.flatMap((c) => c.parcelas);
  const pagas = todasParcelas.filter((p) => p.status === "paga" && p.dataPagamento);
  const pagasNaData = pagas.filter((p) => p.dataPagamento! <= p.vencimento);
  const vencidas = linhas.flatMap((l) => (l.r.emAtraso.parcelas ? [l.r.emAtraso] : []));
  const campos = cs.reduce((a, c) => ({ p: a.p + c.camposObrigatorios.preenchidos, t: a.t + c.camposObrigatorios.total }), { p: 0, t: 0 });
  const tempos = cs.map((c) => c.liberacaoAte1aImportacaoDias).filter((v): v is number => v != null);
  const comPag = cs.reduce((s, c) => s + c.parcelasComPagamento, 0);
  const meses = Array.from({ length: 24 }, (_, i) => somaMeses(hoje.slice(0, 7) + "-01", i).slice(0, 7));
  const projecao = meses.map((m) => ({
    mes: m,
    principal: r2(todasParcelas.filter((p) => p.vencimento.slice(0, 7) === m && p.status !== "paga").reduce((s, p) => s + p.principal, 0)),
    juros: r2(todasParcelas.filter((p) => p.vencimento.slice(0, 7) === m && p.status !== "paga").reduce((s, p) => s + p.juros, 0)),
  }));
  const custoMedio = pondera((l) => l.r.cet ?? l.r.taxaTotal);
  return {
    dividaTotal: total,
    contratosAtivos: ativos.length,
    porCredor: agrupar((c) => c.credor),
    porTipoAtivo: agrupar((c) => c.tipoAtivo ?? "Sem ativo"),
    porEmpresa: agrupar((c) => c.empresa ?? "—"),
    custoMedioPonderado: custoMedio,
    taxaMediaPonderada: pondera((l) => l.r.taxaTotal),
    prazoMedioMeses: pondera(prazoMeses),
    durationAnos: pvTotal ? pvT / pvTotal : null,
    aderenciaPagamento: pagas.length ? pagasNaData.length / pagas.length : null,
    emAtraso: { parcelas: vencidas.reduce((s, v) => s + v.parcelas, 0), valor: r2(vencidas.reduce((s, v) => s + v.valor, 0)), diasMedios: vencidas.length ? vencidas.reduce((s, v) => s + v.diasMedios * v.parcelas, 0) / Math.max(1, vencidas.reduce((s, v) => s + v.parcelas, 0)) : 0 },
    aConfirmar: { parcelas: linhas.reduce((s, l) => s + l.r.aConfirmar.parcelas, 0), valor: r2(linhas.reduce((s, l) => s + l.r.aConfirmar.valor, 0)) },
    coberturaConciliacao: comPag ? cs.reduce((s, c) => s + c.parcelasConciliadas, 0) / comPag : null,
    qualidadeDados: campos.t ? campos.p / campos.t : null,
    contratosComDivergencia: cs.filter((c) => c.divergenciasAbertas > 0).length,
    tempoMedioImportacaoDias: tempos.length ? tempos.reduce((s, v) => s + v, 0) / tempos.length : null,
    projecao24m: projecao,
    acimaDaMedia: custoMedio == null ? [] : linhas.filter((l) => (l.r.cet ?? l.r.taxaTotal) > custoMedio + 0.005).map((l) => ({ id: l.c.id, numero: l.c.numero, credor: l.c.credor, taxa: l.r.cet ?? l.r.taxaTotal })),
  };
}

// ───────────────────────────── alertas ─────────────────────────────
export type Severidade = "critica" | "alta" | "media" | "info";
export const SEVERIDADE_LABEL: Record<Severidade, string> = { critica: "Crítico", alta: "Alto", media: "Médio", info: "Informativo" };
export type Alerta = { chave: string; regra: string; severidade: Severidade; contratoId: string; numero: string; parcela: number | null; mensagem: string; prazo: string | null };
export const INDEXADORES_POS = ["TJLP", "IPCA", "SELIC", "TLP", "DOLAR", "CDI", "TJ3", "TL6", "TS"];

export function alertasContrato(c: ContratoCarteira, hoje: string, opts: { diasAviso?: number; taxaOportunidadeAa?: number | null } = {}): Alerta[] {
  const out: Alerta[] = [];
  const add = (regra: string, severidade: Severidade, parcela: number | null, mensagem: string, prazo: string | null) =>
    out.push({ chave: `${c.id}|${regra}|${parcela ?? ""}`, regra, severidade, contratoId: c.id, numero: c.numero, parcela, mensagem, prazo });
  const aviso = somaDias(hoje, opts.diasAviso ?? 7);
  const aConfirmar: Parcela[] = [];
  const semRegistro = semRegistroPagamento(c);
  for (const p of c.parcelas) {
    const s = statusNaData(p, hoje);
    if (aConfirmarNaData(c, p, hoje, semRegistro)) aConfirmar.push(p);
    else if (s === "vencida" || s === "parcial") add("parcela_vencida", "critica", p.numero, `Parcela ${p.numero} venceu em ${br(p.vencimento)} (${fmt(p.total - (p.valorPago ?? 0))} em aberto).`, p.vencimento);
    else if (s === "a_vencer" && p.vencimento >= hoje && p.vencimento <= aviso) add("vence_7_dias", "alta", p.numero, `Parcela ${p.numero} vence em ${br(p.vencimento)}: ${fmt(p.total)}.`, p.vencimento);
  }
  const somaAc = fmt(aConfirmar.reduce((t, p) => t + p.total, 0));
  if (aConfirmar.length && c.saldoBancoEm) add("extrato_desatualizado", "alta", null, `Último extrato é de ${br(c.saldoBancoEm)}: ${aConfirmar.length} parcela(s) venceram depois (${somaAc}). Importe o extrato atual ou registre os pagamentos.`, null);
  else if (aConfirmar.length) add("sem_extrato", "media", null, `Sem extrato do banco: ${aConfirmar.length} parcela(s) já venceram pelo cronograma do contrato (${somaAc}) e o saldo presume que foram pagas. Importe o extrato para confirmar.`, null);
  const primeiraAm = [...c.parcelas].sort((a, b) => a.numero - b.numero).find((p) => p.principal > 0);
  if (primeiraAm && primeiraAm.vencimento >= hoje && primeiraAm.vencimento <= somaDias(hoje, 30)) add("inicio_amortizacao", "media", primeiraAm.numero, `Fim da carência: a partir de ${br(primeiraAm.vencimento)} a parcela passa a ${fmt(primeiraAm.total)} (inclui principal).`, primeiraAm.vencimento);
  if (c.indexador && INDEXADORES_POS.some((i) => c.indexador!.toUpperCase().includes(i))) {
    const venc = c.parcelas.filter((p) => p.vencimento <= hoje && p.status !== "paga").at(-1);
    if (venc) add("reajuste_indexador", "media", venc.numero, `Operação indexada a ${c.indexador}: atualize o extrato após o vencimento de ${br(venc.vencimento)}.`, somaDias(venc.vencimento, 5));
  }
  if (!c.ativoCompleto) add("sem_ativo", "alta", null, "Contrato sem bem completo: falta nota fiscal, chassi ou placa.", null);
  if (c.divergenciasAbertas > 0) add("divergencia_aberta", "alta", null, `${c.divergenciasAbertas} divergência(s) de conciliação em aberto.`, null);
  const r = resumoContrato(c, hoje);
  const taxa = r.cet ?? r.taxaTotal;
  if (opts.taxaOportunidadeAa != null && taxa > opts.taxaOportunidadeAa + 0.01 && r.saldo.total > 0) {
    const sim = simular(c, hoje, r.saldo.total, "quitacao");
    add("quitacao_vantajosa", "info", null, `Custo ${(taxa * 100).toFixed(2)}% a.a. acima do custo de oportunidade (${(opts.taxaOportunidadeAa * 100).toFixed(2)}%): quitar hoje (${fmt(sim.valorAporte)}) evita ${fmt(sim.economia)} de juros.`, null);
  }
  return out;
}
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Itens obrigatórios do cadastro (índice de qualidade de dados). */
export function camposObrigatorios(c: { numero?: string | null; credor?: string | null; valorFinanciado?: number | null; dataLiberacao?: string | null; taxaAgenteAa?: number | null; qtdParcelas?: number | null; sistema?: string | null; valorBem?: number | null }, ativos: { nota_fiscal?: string | null; chassi?: string | null; placa?: string | null }[]) {
  const itens = [c.numero, c.credor, c.valorFinanciado, c.dataLiberacao, c.taxaAgenteAa, c.qtdParcelas, c.sistema, c.valorBem];
  const doAtivo = ativos.length ? ativos.flatMap((a) => [a.nota_fiscal, a.chassi, a.placa]) : [null, null, null];
  const todos = [...itens, ...doAtivo];
  return { preenchidos: todos.filter((v) => v != null && v !== "").length, total: todos.length };
}
export const ativoCompleto = (ativos: { nota_fiscal?: string | null; chassi?: string | null; placa?: string | null }[]) =>
  ativos.length > 0 && ativos.every((a) => !!a.nota_fiscal?.trim() && !!a.chassi?.trim() && !!a.placa?.trim());
