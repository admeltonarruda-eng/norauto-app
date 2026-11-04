// Regras puras (browser-safe) para logos de cliente nos relatórios.

/** Raiz do CNPJ (8 primeiros dígitos) — identifica a empresa, valendo para matriz e filiais. */
export function cnpjRaiz(cnpj: string | null | undefined): string | null {
  const d = String(cnpj ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(0, 8) : null;
}

/** Encaixa uma imagem (w×h) numa caixa máxima mantendo a proporção. */
export function encaixarLogo(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(maxW / w, maxH / h);
  return { w: Math.round(w * k * 100) / 100, h: Math.round(h * k * 100) / 100 };
}

/** Iniciais exibidas quando o cliente ainda não tem logo (ex.: "Polo Segurança Especializada" → "PS"). */
export function iniciaisCliente(nome: string | null | undefined): string {
  const ignorar = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "&", "LTDA", "S/A", "SA", "S.A", "S.A.", "ME", "EIRELI"]);
  const partes = String(nome ?? "")
    .toUpperCase()
    .split(/[\s\-–—/.,]+/)
    .filter((p) => p && !ignorar.has(p));
  return partes.slice(0, 2).map((p) => p[0]).join("") || "?";
}
