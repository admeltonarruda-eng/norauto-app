/**
 * Verificação de versão (browser-safe): compara os scripts carregados nesta aba com os
 * da página publicada agora. Se mudaram, a aba está com código antigo.
 * Em desenvolvimento (sem arquivos /assets/ com hash) nunca acusa versão antiga.
 */
export function scriptsDoHtml(html: string): string[] {
  return [...new Set([...html.matchAll(/\/assets\/[^"'\s>]+\.js/g)].map((m) => m[0]))].sort();
}

export function versaoDesatualizada(carregados: string[], atuais: string[]): boolean {
  if (!carregados.length || !atuais.length) return false;
  return atuais.some((s) => !carregados.includes(s));
}

/** true = a aba está com código antigo. Falha de rede nunca bloqueia (retorna false). */
export async function abaDesatualizada(): Promise<boolean> {
  if (typeof document === "undefined") return false;
  const carregados = [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((s) => new URL(s.src, location.href).pathname)
    .concat([...document.querySelectorAll<HTMLLinkElement>("link[rel=modulepreload]")].map((l) => new URL(l.href, location.href).pathname))
    .filter((p) => p.startsWith("/assets/"));
  if (!carregados.length) return false;
  try {
    const r = await fetch(location.pathname, { cache: "no-store", headers: { accept: "text/html" } });
    if (!r.ok) return false;
    return versaoDesatualizada(carregados, scriptsDoHtml(await r.text()));
  } catch { return false; }
}
