/**
 * Envio do e-mail de fechamento da medição (um destinatário por chamada).
 * Destinatário descadastrado/bloqueado é resultado esperado, nunca reenviado.
 */
import { EmailAPIError } from "@lovable.dev/email-js";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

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

export async function sendClosingEmail(to: string, data: ClosingEmailData, idempotencyKey: string): Promise<MailResult> {
  try {
    return await sendTemplateEmail("medicao-fechamento", to, { templateData: { ...data }, idempotencyKey });
  } catch (e) {
    // Domínio ainda em verificação: fica "aguardando e-mail" e tenta de novo na próxima rodada.
    if (e instanceof EmailAPIError && e.code === "domain_not_verified") return { sent: false, reason: "email_nao_configurado" };
    throw e;
  }
}
