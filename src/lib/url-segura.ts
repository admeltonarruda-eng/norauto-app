/** Só deixa abrir/mostrar endereços seguros (http/https, blob, imagem embutida e caminhos do próprio site). Outros (ex.: "javascript:") viram undefined. */
export function urlSegura(url: string | null | undefined): string | undefined {
  const u = String(url ?? "").trim();
  if (!u) return undefined;
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u)) return u;
  try {
    const p = new URL(u);
    return ["http:", "https:", "blob:"].includes(p.protocol) ? u : undefined;
  } catch {
    return undefined;
  }
}
