/**
 * Regra financeira única para todos os painéis.
 * - Bruto: valor_bruto das medições (itens + despesas reembolsáveis), já recalculado no banco.
 * - Glosa: glosa do fornecedor registrada na medição; SLA: glosa de SLA registrada (somadas separadamente).
 * - Líquido: valor_liquido registrado (bruto − glosa − SLA).
 * - "Medido" = medições que já saíram do rascunho; "Aprovado" = status aprovado.
 * - Saldo do contrato = valor contratado − líquido aprovado (pode ficar negativo = estouro).
 */

export type MeasurementStatus =
  | "rascunho" | "enviado_fornecedor" | "em_validacao_fiscal" | "em_rateio_analista" | "aprovacao_gestor" | "aprovado" | "rejeitado";

export interface MeasRow {
  status: MeasurementStatus | string;
  bruto: number | null;
  glosa: number | null;
  glosa_sla: number | null;
  liquido: number | null;
  qtd?: number | null;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const n = (v: number | null | undefined) => Number(v ?? 0) || 0;

export const isMedido = (s: string) => s !== "rascunho" && s !== "rejeitado";
export const isEmAprovacao = (s: string) => isMedido(s) && s !== "aprovado";

export interface FinanceTotals {
  medidoBruto: number;
  medidoLiquido: number;
  emAprovacaoLiquido: number;
  aprovadoBruto: number;
  aprovadoGlosa: number;
  aprovadoSla: number;
  aprovadoLiquido: number;
  provisionado: number;
}

export function totals(rows: MeasRow[]): FinanceTotals {
  const t: FinanceTotals = { medidoBruto: 0, medidoLiquido: 0, emAprovacaoLiquido: 0, aprovadoBruto: 0, aprovadoGlosa: 0, aprovadoSla: 0, aprovadoLiquido: 0, provisionado: 0 };
  for (const r of rows) {
    const s = String(r.status);
    if (s === "rascunho") { t.provisionado += n(r.bruto); continue; }
    if (!isMedido(s)) continue;
    t.medidoBruto += n(r.bruto);
    t.medidoLiquido += n(r.liquido);
    if (s === "aprovado") {
      t.aprovadoBruto += n(r.bruto);
      t.aprovadoGlosa += n(r.glosa);
      t.aprovadoSla += n(r.glosa_sla);
      t.aprovadoLiquido += n(r.liquido);
    } else {
      t.emAprovacaoLiquido += n(r.liquido);
    }
  }
  (Object.keys(t) as (keyof FinanceTotals)[]).forEach((k) => { t[k] = round2(t[k]); });
  return t;
}

export function saldoContrato(valorContratado: number | null | undefined, aprovadoLiquido: number) {
  const v = n(valorContratado);
  return { saldo: round2(v - aprovadoLiquido), consumoPct: v > 0 ? aprovadoLiquido / v : null };
}

/** Percentual de glosa sobre o bruto aprovado (fornecedor + SLA). */
export function glosaPct(t: FinanceTotals) {
  return t.aprovadoBruto > 0 ? (t.aprovadoGlosa + t.aprovadoSla) / t.aprovadoBruto : 0;
}

/** Concentração da carteira: participação acumulada dos N maiores. */
export function concentracao(valores: number[], top = 5) {
  const tot = valores.reduce((s, v) => s + v, 0);
  if (tot <= 0) return 0;
  return [...valores].sort((a, b) => b - a).slice(0, top).reduce((s, v) => s + v, 0) / tot;
}

/** Impacto mensal estimado de um reajuste. */
export function impactoReajuste(valorMensal: number | null | undefined, indicePct: number) {
  return round2(n(valorMensal) * (indicePct / 100));
}
