/**
 * Envio do e-mail de fechamento da medição (um destinatário por chamada).
 * Fica desativado até o domínio de envio de e-mail ser configurado; enquanto isso o
 * robô registra os fechamentos como "aguardando e-mail" sem marcar nada como enviado.
 */
export interface ClosingEmailData {
  cliente: string;
  contrato: string;
  frente: string;
  competencia: string;
  periodo: string;
  valorBruto: number;
  valorGlosa: number;
  valorSla: number;
  valorLiquido: number;
  documento: string | null;
  nfPrevista: string | null;
}

export type MailResult = { sent: true } | { sent: false; reason: "email_nao_configurado" | "recipient_suppressed" };

export const EMAIL_CONFIGURADO = false;

export async function sendClosingEmail(_to: string, _data: ClosingEmailData, _idempotencyKey: string): Promise<MailResult> {
  return { sent: false, reason: "email_nao_configurado" };
}
