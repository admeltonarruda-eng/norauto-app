import { normalizarEmail } from "./area-cliente-qr";

export function gerarCodigoQr(): string {
  let codigo = "";
  while (codigo.length < 8) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const b of bytes) if (b < 250 && codigo.length < 8) codigo += String(b % 10);
  }
  return codigo;
}

export async function hashCodigoQr(id: string, codigo: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}:${codigo}`));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

type Sessao = { qr_token_id: string; contract_id: string; email_normalizado: string | null; expira_em: string; verificacao_id: string | null; verificado_em: string | null };
type Prova = { id: string; qr_token_id: string; contract_id: string; email_normalizado: string; consumido_em: string | null; enviado_em: string | null };
export function sessaoQrVerificada(s: Sessao, p: Prova | null, qr: string, emails: string[], agora = Date.now()): boolean {
  return !!p && !!s.verificado_em && Number.isFinite(Date.parse(s.verificado_em)) && Date.parse(s.verificado_em) <= agora
    && Date.parse(s.expira_em) > agora && !!p.enviado_em && !!p.consumido_em
    && s.verificacao_id === p.id && s.qr_token_id === qr && p.qr_token_id === qr
    && s.contract_id === p.contract_id && !!s.email_normalizado && s.email_normalizado === p.email_normalizado
    && emails.map(normalizarEmail).includes(s.email_normalizado);
}