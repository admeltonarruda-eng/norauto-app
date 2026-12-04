/** Campos editáveis: decimal com vírgula ou ponto; milhar só no formato BR inequívoco. */
export function numeroEdicao(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  let normal = t;
  if (t.includes(",")) {
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(t)) return null;
    normal = t.replace(/\./g, "").replace(",", ".");
  } else if (!/^-?\d+(?:\.\d+)?$/.test(t)) return null;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}
