/** Status automático do ciclo mensal de faturamento (BMM → NF → recebimento). Browser-safe e testável. */

export type BillingTone = "ok" | "warning" | "danger" | "done" | "late" | "muted";
export type BillingStage = "bmm" | "nf" | "recebimento" | "concluido";

export interface BillingCycleLike {
  bmm_previsto?: string | null;
  bmm_enviado_em?: string | null;
  nf_prevista?: string | null;
  nf_emitida_em?: string | null;
  vencimento?: string | null;
  pago_em?: string | null;
  atraso_cliente?: boolean | null;
  valor_faturado?: number | null;
  valor_pago?: number | null;
}

export interface BillingStatus {
  stage: BillingStage;
  label: string;
  tone: BillingTone;
  /** Dias até a próxima data (negativo = atrasado). */
  dias: number | null;
  nfNoPrazo: boolean | null;
  vencidoDias: number | null;
}

const DAY = 86400000;
const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const diffDias = (a: string, b: string) => Math.round((d(a) - d(b)) / DAY);
export const hojeIso = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

function prazoLabel(dias: number, acao: string): { label: string; tone: BillingTone } {
  if (dias < 0) return { label: `Atrasado — ${Math.abs(dias)} dia(s)`, tone: "danger" };
  if (dias === 0) return { label: `${acao} hoje`, tone: "warning" };
  if (dias === 1) return { label: `${acao} amanhã`, tone: "warning" };
  return { label: `No prazo — ${dias} dia(s)`, tone: "ok" };
}

export function billingStatus(c: BillingCycleLike, hoje: string = hojeIso()): BillingStatus {
  const nfNoPrazo = c.nf_emitida_em && c.nf_prevista ? diffDias(c.nf_emitida_em, c.nf_prevista) <= 0 : null;

  if (c.pago_em) {
    const atraso = c.vencimento ? diffDias(c.pago_em, c.vencimento) : 0;
    return { stage: "concluido", label: atraso > 0 ? `Recebido com ${atraso} dia(s) de atraso` : "Recebido", tone: "done", dias: null, nfNoPrazo, vencidoDias: null };
  }

  if (c.nf_emitida_em) {
    if (c.vencimento) {
      const v = diffDias(c.vencimento, hoje);
      if (v < 0) return { stage: "recebimento", label: `Pagamento vencido — ${Math.abs(v)} dia(s)`, tone: "danger", dias: v, nfNoPrazo, vencidoDias: Math.abs(v) };
    }
    if (c.atraso_cliente) return { stage: "recebimento", label: "Concluído com atraso por conta do cliente", tone: "late", dias: null, nfNoPrazo, vencidoDias: null };
    return {
      stage: "recebimento",
      label: nfNoPrazo === false ? "Concluído após o prazo" : "Concluído no prazo",
      tone: nfNoPrazo === false ? "late" : "done",
      dias: c.vencimento ? diffDias(c.vencimento, hoje) : null,
      nfNoPrazo,
      vencidoDias: null,
    };
  }

  if (!c.bmm_enviado_em && c.bmm_previsto) {
    const dias = diffDias(c.bmm_previsto, hoje);
    if (dias < 0) {
      if (c.atraso_cliente) return { stage: "bmm", label: "Aguardando cliente (BMM)", tone: "late", dias, nfNoPrazo, vencidoDias: null };
      return { stage: "bmm", label: `BMM atrasado — ${Math.abs(dias)} dia(s)`, tone: "danger", dias, nfNoPrazo, vencidoDias: null };
    }
    const p = prazoLabel(dias, "Enviar BMM");
    return { stage: "bmm", label: dias > 1 ? `BMM no prazo — ${dias} dia(s)` : p.label, tone: p.tone, dias, nfNoPrazo, vencidoDias: null };
  }

  if (c.nf_prevista) {
    const dias = diffDias(c.nf_prevista, hoje);
    if (dias < 0 && c.atraso_cliente) return { stage: "nf", label: "Aguardando cliente (pedido/aprovação)", tone: "late", dias, nfNoPrazo, vencidoDias: null };
    const p = prazoLabel(dias, "Emitir");
    return { stage: "nf", label: p.label, tone: p.tone, dias, nfNoPrazo, vencidoDias: null };
  }
  return { stage: "nf", label: "Sem datas definidas", tone: "muted", dias: null, nfNoPrazo, vencidoDias: null };
}

export type AgingFaixa = "a_vencer" | "ate_30" | "ate_60" | "ate_90" | "mais_90";
export const AGING_LABEL: Record<AgingFaixa, string> = {
  a_vencer: "A vencer",
  ate_30: "Vencido até 30 dias",
  ate_60: "31 a 60 dias",
  ate_90: "61 a 90 dias",
  mais_90: "Mais de 90 dias",
};

/** Faixa de contas a receber (só NF emitida e ainda não paga). */
export function agingFaixa(c: BillingCycleLike, hoje: string = hojeIso()): AgingFaixa | null {
  if (!c.nf_emitida_em || c.pago_em || !c.vencimento) return null;
  const atraso = diffDias(hoje, c.vencimento);
  if (atraso <= 0) return "a_vencer";
  if (atraso <= 30) return "ate_30";
  if (atraso <= 60) return "ate_60";
  if (atraso <= 90) return "ate_90";
  return "mais_90";
}

/** Data de vencimento a partir da emissão da NF e do prazo em dias. */
export function vencimentoDe(nfEmitida: string, prazoDias: number): string {
  const t = d(nfEmitida) + Math.max(0, prazoDias) * DAY;
  return new Date(t).toISOString().slice(0, 10);
}
