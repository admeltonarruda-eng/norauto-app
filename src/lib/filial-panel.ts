/**
 * Painel por filial: plano da receita × medido × faturado e demais processos de cada unidade (CNPJ).
 * Browser-safe e testável — uma regra para o painel e exportações.
 *
 * - Cada contrato soma só na sua filial principal (contracts.filial_id); compartilhados são só contados,
 *   para o total geral bater com a soma das unidades.
 * - Plano da receita do ano: orçamento (BP) do contrato no ano quando existe; senão
 *   valor mensal de referência × meses do ano dentro da vigência.
 * - "Até o mês": de janeiro até o mês de referência, inclusive.
 */
import { diffDias } from "./billing-status";

export const MESES_ABREV = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"] as const;
export const ORC_COLS = ["valor_jan", "valor_fev", "valor_mar", "valor_abr", "valor_mai", "valor_jun", "valor_jul", "valor_ago", "valor_set", "valor_out", "valor_nov", "valor_dez"] as const;

/** Aderência mínima para "no plano" e limite de "atenção" (abaixo disso = abaixo do plano). */
export const ADERENCIA_OK = 0.95;
export const ADERENCIA_ATENCAO = 0.8;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => Number(v ?? 0) || 0;

/** "ABR/2026" → { ano: 2026, mes: 4 }. */
export function parseCompetencia(s: string | null | undefined): { ano: number; mes: number } | null {
  const m = /^([A-Z]{3})\/(\d{4})$/.exec((s ?? "").trim().toUpperCase());
  if (!m) return null;
  const idx = MESES_ABREV.indexOf(m[1] as (typeof MESES_ABREV)[number]);
  return idx < 0 ? null : { ano: Number(m[2]), mes: idx + 1 };
}

const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const iso = (ano: number, mes: number, dia: number) => `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

/** Meses (1–12) do ano em que o contrato está vigente. fim = null → prazo indeterminado. */
export function mesesVigentesNoAno(inicio: string, fim: string | null, ano: number): number[] {
  const out: number[] = [];
  for (let m = 1; m <= 12; m++) {
    const ini = iso(ano, m, 1);
    const end = iso(ano, m, ultimoDia(ano, m));
    if (diffDias(inicio, end) > 0) continue;
    if (fim && diffDias(fim, ini) < 0) continue;
    out.push(m);
  }
  return out;
}

export interface PlanoContrato {
  planoAno: number;
  planoAteMes: number;
  origem: "orcamento" | "mensal" | "sem_plano";
}

export function planoDoContrato(args: {
  inicio: string;
  fim: string | null;
  mensalRef: number;
  /** 12 valores do orçamento (jan–dez) ou null quando não há BP no ano. */
  orcamentoMensal?: number[] | null;
  ano: number;
  ateMes: number;
}): PlanoContrato {
  const orc = args.orcamentoMensal;
  if (orc && orc.some((v) => num(v) > 0)) {
    return {
      planoAno: r2(orc.reduce((s, v) => s + num(v), 0)),
      planoAteMes: r2(orc.slice(0, args.ateMes).reduce((s, v) => s + num(v), 0)),
      origem: "orcamento",
    };
  }
  const meses = mesesVigentesNoAno(args.inicio, args.fim, args.ano);
  const ref = num(args.mensalRef);
  if (ref <= 0 || meses.length === 0) return { planoAno: 0, planoAteMes: 0, origem: "sem_plano" };
  return { planoAno: r2(ref * meses.length), planoAteMes: r2(ref * meses.filter((m) => m <= args.ateMes).length), origem: "mensal" };
}

export type FaixaAderencia = "no_plano" | "atencao" | "abaixo" | "sem_plano";
export const FAIXA_LABEL: Record<FaixaAderencia, string> = {
  no_plano: "No plano",
  atencao: "Atenção",
  abaixo: "Abaixo do plano",
  sem_plano: "Sem plano",
};

export function aderencia(realizado: number, plano: number): { pct: number | null; faixa: FaixaAderencia } {
  if (!(plano > 0)) return { pct: null, faixa: "sem_plano" };
  const pct = realizado / plano;
  return { pct, faixa: pct >= ADERENCIA_OK ? "no_plano" : pct >= ADERENCIA_ATENCAO ? "atencao" : "abaixo" };
}

/** Totais numéricos de uma unidade. Todos somáveis. */
export interface TotaisFilial {
  contratos: number;
  contratosAtivos: number;
  planoAno: number;
  planoAteMes: number;
  medido: number;
  aprovado: number;
  emAprovacao: number;
  emAprovacaoQtd: number;
  faturado: number;
  aguardandoLiberacao: number;
  faturamentoAtrasado: number;
  recebimentoVencidoQtd: number;
  recebimentoVencidoValor: number;
  contratosVencidos: number;
  contratosVencendo: number;
  colaboradores: number;
  docsVencidos: number;
  docsAVencer: number;
  acoesAtrasadas: number;
}

export const totaisVazios = (): TotaisFilial => ({
  contratos: 0, contratosAtivos: 0, planoAno: 0, planoAteMes: 0, medido: 0, aprovado: 0, emAprovacao: 0, emAprovacaoQtd: 0,
  faturado: 0, aguardandoLiberacao: 0, faturamentoAtrasado: 0, recebimentoVencidoQtd: 0, recebimentoVencidoValor: 0,
  contratosVencidos: 0, contratosVencendo: 0, colaboradores: 0, docsVencidos: 0, docsAVencer: 0, acoesAtrasadas: 0,
});

/** Soma parcelas por filial (chave null = sem filial). Valores em R$ arredondados a centavos. */
export function somarPorFilial(parcelas: { filialId: string | null; t: Partial<TotaisFilial> }[]): Map<string | null, TotaisFilial> {
  const out = new Map<string | null, TotaisFilial>();
  for (const p of parcelas) {
    const acc = out.get(p.filialId) ?? totaisVazios();
    (Object.keys(p.t) as (keyof TotaisFilial)[]).forEach((k) => { acc[k] = r2(acc[k] + num(p.t[k])); });
    out.set(p.filialId, acc);
  }
  return out;
}

export function totalGeral(m: Iterable<TotaisFilial>): TotaisFilial {
  const acc = totaisVazios();
  for (const t of m) (Object.keys(acc) as (keyof TotaisFilial)[]).forEach((k) => { acc[k] = r2(acc[k] + t[k]); });
  return acc;
}

/** Quantidade de pendências operacionais da unidade (para ordenar e destacar). */
export const pendenciasDaFilial = (t: TotaisFilial) =>
  t.aguardandoLiberacao + t.faturamentoAtrasado + t.recebimentoVencidoQtd + t.contratosVencidos + t.docsVencidos + t.acoesAtrasadas;
