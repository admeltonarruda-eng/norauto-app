/**
 * Saldo do contrato — físico (medido aprovado) e financeiro (faturado) lado a lado — e alerta de saldo.
 * Browser-safe e testável: a mesma regra serve à tela do contrato, ao painel de receita e aos avisos.
 *
 * - Valor atual = valor contratual (QQP ou mensal × vigência) + soma dos aditivos de valor.
 * - Saldo físico = valor atual − líquido aprovado.  Saldo financeiro = valor atual − faturado.
 * - Disponível = saldo físico − líquido em aprovação (já comprometido).
 * - Necessidade até o fim = valor mensal de referência × meses restantes.
 * - Alerta: sem saldo (disponível ≤ 0), insuficiente (não cobre os meses restantes),
 *   baixo (disponível < 10% do valor atual) ou ok. Prazo encerrado/indeterminado não gera alerta de prazo.
 */
import { diffDias } from "./billing-status";
import { fimDoPrazo, MES_MEDIO_DIAS, valorContratado } from "./contract-revenue";

export const SALDO_BAIXO_PCT = 0.1;

export type AlertaSaldo = "sem_saldo" | "insuficiente" | "baixo" | "ok" | "sem_valor";

export interface SaldoInput {
  contratadoBase: number;
  aditivosValor: number;
  aprovadoLiquido: number;
  emAprovacaoLiquido: number;
  provisionado: number;
  faturado: number;
  mensalRef: number;
  /** Fim do prazo vigente (null = indeterminado). */
  fimPrazo: string | null;
  hoje: string;
}

export interface SaldoContrato {
  valorAtual: number;
  saldoFisico: number;
  saldoFinanceiro: number;
  disponivel: number;
  consumoFisicoPct: number | null;
  consumoFinanceiroPct: number | null;
  provisionado: number;
  mesesRestantes: number | null;
  necessidadeAteFim: number | null;
  /** Quantos meses o saldo disponível cobre no valor mensal de referência. */
  mesesCobertos: number | null;
  /** Diferença entre o disponível e a necessidade até o fim (negativo = vai faltar). */
  folga: number | null;
  alerta: AlertaSaldo;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => Number(v) || 0;

export function saldoDoContrato(i: SaldoInput): SaldoContrato {
  const valorAtual = r2(num(i.contratadoBase) + num(i.aditivosValor));
  const aprovado = num(i.aprovadoLiquido);
  const saldoFisico = r2(valorAtual - aprovado);
  const saldoFinanceiro = r2(valorAtual - num(i.faturado));
  const disponivel = r2(saldoFisico - num(i.emAprovacaoLiquido));
  const mensal = num(i.mensalRef);

  let mesesRestantes: number | null = null;
  if (i.fimPrazo) {
    const dias = diffDias(i.fimPrazo, i.hoje);
    mesesRestantes = dias > 0 ? Math.max(1, Math.round(dias / MES_MEDIO_DIAS)) : 0;
  }
  const necessidadeAteFim = mesesRestantes != null && mensal > 0 ? r2(mensal * mesesRestantes) : null;
  const mesesCobertos = mensal > 0 ? Math.max(0, disponivel) / mensal : null;
  const folga = necessidadeAteFim != null ? r2(disponivel - necessidadeAteFim) : null;

  let alerta: AlertaSaldo;
  if (valorAtual <= 0) alerta = "sem_valor";
  else if (disponivel <= 0) alerta = "sem_saldo";
  else if (folga != null && mesesRestantes! > 0 && folga < 0) alerta = "insuficiente";
  else if (disponivel < valorAtual * SALDO_BAIXO_PCT) alerta = "baixo";
  else alerta = "ok";

  return {
    valorAtual,
    saldoFisico,
    saldoFinanceiro,
    disponivel,
    consumoFisicoPct: valorAtual > 0 ? aprovado / valorAtual : null,
    consumoFinanceiroPct: valorAtual > 0 ? num(i.faturado) / valorAtual : null,
    provisionado: r2(num(i.provisionado)),
    mesesRestantes,
    necessidadeAteFim,
    mesesCobertos,
    folga,
    alerta,
  };
}

export const ALERTA_LABEL: Record<AlertaSaldo, string> = {
  sem_saldo: "Sem saldo",
  insuficiente: "Saldo não cobre o prazo",
  baixo: "Saldo baixo",
  ok: "Saldo suficiente",
  sem_valor: "Sem valor contratual",
};

export const precisaAtencao = (a: AlertaSaldo) => a === "sem_saldo" || a === "insuficiente" || a === "baixo";

/** Soma os aditivos de valor (acréscimos positivos, supressões negativas). */
export const somaAditivos = (aditivos: { valor_acrescimo: number | null }[]) =>
  r2(aditivos.reduce((s, a) => s + num(a.valor_acrescimo), 0));

/** Linhas cruas da carteira para calcular o saldo de vários contratos de uma vez. */
export interface CarteiraRows {
  contracts: { id: string; numero_contrato: string; contratada: string; status: string; data_inicio: string; data_vencimento: string; termino_aditivo_vigente: string | null; prazo_indeterminado: boolean; vigencia_meses: number | null }[];
  fronts: { contract_id: string; ativo: boolean; valor_mensal_medio: number | null; valor_contratual: number | null }[];
  qqp: { contract_id: string; quantidade_contratada: number | null; quantidade_aditivo: number | null; preco_unitario: number | null; preco_unitario_aditivo: number | null }[];
  meds: { contract_id: string; status: string; valor_liquido: number | null; valor_bruto: number | null }[];
  aditivos: { contract_id: string; valor_acrescimo: number | null }[];
}

/** Saldo físico de cada contrato não vencido (faturado não entra no alerta). */
export function saldosDaCarteira(rows: CarteiraRows, hoje: string) {
  const by = <T extends { contract_id: string }>(xs: T[]) => {
    const m = new Map<string, T[]>();
    xs.forEach((x) => m.set(x.contract_id, [...(m.get(x.contract_id) ?? []), x]));
    return m;
  };
  const fr = by(rows.fronts), qq = by(rows.qqp), md = by(rows.meds), ad = by(rows.aditivos);
  return rows.contracts
    .filter((c) => c.status !== "vencido")
    .map((c) => {
      const mensalRef = (fr.get(c.id) ?? []).filter((f) => f.ativo).reduce((s, f) => s + num(f.valor_mensal_medio ?? f.valor_contratual), 0);
      const qqpTotal = (qq.get(c.id) ?? []).reduce((s, r) => s + num(r.quantidade_contratada) * num(r.preco_unitario) + num(r.quantidade_aditivo) * num(r.preco_unitario_aditivo ?? r.preco_unitario), 0);
      const ms = md.get(c.id) ?? [];
      const soma = (st: (s: string) => boolean, k: "valor_liquido" | "valor_bruto" = "valor_liquido") => ms.filter((m) => st(m.status)).reduce((s, m) => s + num(m[k]), 0);
      const saldo = saldoDoContrato({
        contratadoBase: valorContratado(c, qqpTotal, mensalRef).valor,
        aditivosValor: somaAditivos(ad.get(c.id) ?? []),
        aprovadoLiquido: soma((s) => s === "aprovado"),
        emAprovacaoLiquido: soma((s) => s !== "aprovado" && s !== "rascunho" && s !== "rejeitado"),
        provisionado: soma((s) => s === "rascunho", "valor_bruto"),
        faturado: 0,
        mensalRef,
        fimPrazo: fimDoPrazo(c),
        hoje,
      });
      return { contrato: c, saldo };
    });
}
