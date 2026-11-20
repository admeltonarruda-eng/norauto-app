/** Limite de tentativas no navegador para formulários sensíveis (login, recuperar senha).
 *  Complementa o limite do servidor de login; não substitui. Estado guardado no localStorage. */
export const MAX_TENTATIVAS = 5;
export const BLOQUEIO_MS = 5 * 60_000;

type Estado = { falhas: number; ate: number };
type Armazem = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const chave = (form: string) => `limite:${form}`;
const ler = (a: Armazem, form: string): Estado => {
  try { const v = JSON.parse(a.getItem(chave(form)) ?? ""); return { falhas: Number(v.falhas) || 0, ate: Number(v.ate) || 0 }; }
  catch { return { falhas: 0, ate: 0 }; }
};
const armazem = (): Armazem | null => (typeof window === "undefined" ? null : window.localStorage);

/** Minutos restantes de bloqueio (0 = liberado). */
export function bloqueioRestante(form: string, agora = Date.now(), a: Armazem | null = armazem()): number {
  if (!a) return 0;
  const e = ler(a, form);
  return e.ate > agora ? Math.ceil((e.ate - agora) / 60_000) : 0;
}

/** Registra uma falha; ao chegar em MAX_TENTATIVAS bloqueia por BLOQUEIO_MS. */
export function registrarFalha(form: string, agora = Date.now(), a: Armazem | null = armazem()): void {
  if (!a) return;
  const e = ler(a, form);
  const falhas = (e.ate && e.ate <= agora ? 0 : e.falhas) + 1;
  a.setItem(chave(form), JSON.stringify(falhas >= MAX_TENTATIVAS ? { falhas: 0, ate: agora + BLOQUEIO_MS } : { falhas, ate: 0 }));
}

export function limparTentativas(form: string, a: Armazem | null = armazem()): void {
  a?.removeItem(chave(form));
}

export const mensagemBloqueio = (min: number) => `Muitas tentativas. Aguarde ${min} minuto(s) e tente de novo.`;
