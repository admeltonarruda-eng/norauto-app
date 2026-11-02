/**
 * Receita por contrato: valor contratual, faturamento acumulado e o que falta até o fim do prazo.
 * Browser-safe e testável — mesma regra para o painel e para exportações.
 *
 * - Valor contratual: QQP quando existe; senão mensal de referência × meses de vigência
 *   (prazo indeterminado: referência de 12 meses), mais os aditivos de valor.
 * - Faturado acumulado: ciclos com NF emitida (valor faturado do ciclo; se vazio, líquido da medição vinculada).
 * - Fim do prazo: o maior entre o vencimento e o término do aditivo vigente.
 */
import { diffDias } from "./billing-status";

export const MES_MEDIO_DIAS = 30.4375;
/** Tolerância (pontos percentuais) entre % do prazo decorrido e % faturado antes de alertar. */
export const TOLERANCIA_RITMO = 0.15;

export type SituacaoReceita = "no_ritmo" | "abaixo_ritmo" | "excedido" | "vencido" | "indeterminado";

export interface ContratoReceitaBase {
  id: string;
  data_inicio: string;
  data_vencimento: string;
  termino_aditivo_vigente?: string | null;
  prazo_indeterminado: boolean;
  vigencia_meses?: number | null;
}

export interface CicloFaturado {
  nf_emitida_em: string | null;
  valor_faturado: number | null;
  /** Líquido da medição vinculada ao ciclo, usado quando o valor faturado não foi preenchido. */
  valor_medicao?: number | null;
}

export interface ReceitaContrato {
  contratado: number;
  origemContratado: "qqp" | "mensal" | "sem_valor";
  faturado: number;
  saldo: number;
  excedente: number;
  fimPrazo: string | null;
  diasRestantes: number | null;
  mesesRestantes: number | null;
  pctTempo: number | null;
  pctFaturado: number | null;
  /** Quanto precisa faturar por mês, em média, para consumir o saldo até o fim do prazo. */
  ritmoNecessario: number | null;
  situacao: SituacaoReceita;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const mesesEntre = (a: string, b: string) =>
  Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / (MES_MEDIO_DIAS * 86400000)));

export function fimDoPrazo(c: ContratoReceitaBase): string | null {
  if (c.prazo_indeterminado) return null;
  const adit = c.termino_aditivo_vigente ?? null;
  return adit && adit > c.data_vencimento ? adit : c.data_vencimento;
}

export function valorContratado(c: ContratoReceitaBase, qqpTotal: number, mensalRef: number) {
  if (qqpTotal > 0) return { valor: r2(qqpTotal), origem: "qqp" as const };
  const fim = fimDoPrazo(c);
  const meses = c.prazo_indeterminado ? 12 : c.vigencia_meses || mesesEntre(c.data_inicio, fim ?? c.data_vencimento);
  const v = mensalRef * meses;
  return v > 0 ? { valor: r2(v), origem: "mensal" as const } : { valor: 0, origem: "sem_valor" as const };
}

export function faturadoAcumulado(ciclos: CicloFaturado[]): number {
  return r2(
    ciclos
      .filter((c) => c.nf_emitida_em)
      .reduce((s, c) => s + (Number(c.valor_faturado ?? c.valor_medicao ?? 0) || 0), 0),
  );
}

export function receitaContrato(args: {
  contrato: ContratoReceitaBase;
  qqpTotal: number;
  mensalRef: number;
  ciclos: CicloFaturado[];
  hoje: string;
  /** Soma dos aditivos de valor (acréscimos e supressões). */
  aditivosValor?: number;
}): ReceitaContrato {
  const { contrato: c, qqpTotal, mensalRef, ciclos, hoje } = args;
  const base = valorContratado(c, qqpTotal, mensalRef);
  const contratado = r2(Math.max(0, base.valor + (Number(args.aditivosValor) || 0)));
  const origem = base.origem === "sem_valor" && contratado > 0 ? "mensal" : base.origem;
  const faturado = faturadoAcumulado(ciclos);
  const saldo = r2(Math.max(0, contratado - faturado));
  const excedente = r2(Math.max(0, faturado - contratado));
  const pctFaturado = contratado > 0 ? faturado / contratado : null;
  const fim = fimDoPrazo(c);

  if (!fim) {
    return { contratado, origemContratado: origem, faturado, saldo, excedente, fimPrazo: null, diasRestantes: null, mesesRestantes: null, pctTempo: null, pctFaturado, ritmoNecessario: null, situacao: "indeterminado" };
  }

  const dias = diffDias(fim, hoje);
  const total = Math.max(1, diffDias(fim, c.data_inicio));
  const decorrido = Math.min(total, Math.max(0, diffDias(hoje, c.data_inicio)));
  const pctTempo = decorrido / total;
  const mesesRestantes = dias > 0 ? Math.max(1, Math.round(dias / MES_MEDIO_DIAS)) : 0;
  const ritmoNecessario = mesesRestantes > 0 ? r2(saldo / mesesRestantes) : null;

  let situacao: SituacaoReceita;
  if (excedente > 0) situacao = "excedido";
  else if (dias < 0) situacao = "vencido";
  else if (pctFaturado !== null && pctFaturado < pctTempo - TOLERANCIA_RITMO) situacao = "abaixo_ritmo";
  else situacao = "no_ritmo";

  return { contratado, origemContratado: origem, faturado, saldo, excedente, fimPrazo: fim, diasRestantes: dias, mesesRestantes, pctTempo, pctFaturado, ritmoNecessario, situacao };
}

export const SITUACAO_LABEL: Record<SituacaoReceita, string> = {
  no_ritmo: "No ritmo",
  abaixo_ritmo: "Abaixo do prazo",
  excedido: "Acima do contratado",
  vencido: "Prazo encerrado",
  indeterminado: "Prazo indeterminado",
};
