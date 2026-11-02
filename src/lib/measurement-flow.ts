import { supabase } from "@/integrations/supabase/client";

/** Fluxo de aprovação. A regra real é validada no banco (advance_measurement_status); aqui só orienta a tela. */
export const FLOW_ORDER = ["rascunho", "enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor", "aprovado"] as const;
export type FlowStatus = (typeof FLOW_ORDER)[number] | "rejeitado";

export const NEXT_STEP: Record<string, { next: FlowStatus; label: string; roles: string[] }> = {
  rascunho: { next: "enviado_fornecedor", label: "Enviar para validação", roles: ["fornecedor", "admin", "gestor"] },
  enviado_fornecedor: { next: "em_validacao_fiscal", label: "Iniciar validação fiscal", roles: ["fiscal", "admin"] },
  em_validacao_fiscal: { next: "em_rateio_analista", label: "Concluir validação · Enviar p/ rateio", roles: ["fiscal", "admin"] },
  em_rateio_analista: { next: "aprovacao_gestor", label: "Concluir rateio · Enviar p/ aprovação", roles: ["analista", "admin"] },
  aprovacao_gestor: { next: "aprovado", label: "Aprovar medição", roles: ["gestor", "admin"] },
};

export const STATUS_LABEL: Record<string, string> = {
  rascunho: "Rascunho",
  enviado_fornecedor: "Enviado pelo fornecedor",
  em_validacao_fiscal: "Em validação fiscal",
  em_rateio_analista: "Em rateio",
  aprovacao_gestor: "Aprovação do gestor",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
};

/** Mudança para trás (reabrir) ou rejeição exigem motivo. */
export function needsReason(from: string, to: string) {
  if (to === "rejeitado" || from === "rejeitado") return true;
  const a = FLOW_ORDER.indexOf(from as never);
  const b = FLOW_ORDER.indexOf(to as never);
  return a >= 0 && b >= 0 && b < a;
}

export function askReason(message = "Informe o motivo da mudança:"): string | null {
  if (typeof window === "undefined") return null;
  const r = window.prompt(message);
  if (r == null) return null;
  const t = r.trim();
  return t.length ? t : null;
}

/** Muda o status pelo fluxo controlado no banco; lança erro com mensagem clara. */
export async function changeMeasurementStatus(id: string, to: FlowStatus, motivo?: string | null) {
  const { error } = await supabase.rpc("advance_measurement_status", {
    _measurement_id: id,
    _to: to,
    _motivo: motivo ?? undefined,
  });
  if (error) throw new Error(error.message);
}
