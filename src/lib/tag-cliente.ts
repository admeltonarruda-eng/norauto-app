// TAG de identificação do cliente (browser-safe): número/prefixo que o cliente usa para identificar o veículo.
// Fica no cadastro do veículo; O.S. e solicitações guardam a TAG do momento da abertura (gatilho no banco).

export const TAG_MAX = 30;

/** TAG padronizada: sem espaços nas pontas, espaços internos únicos, maiúsculas, até 30 caracteres. Vazia = null. */
export function normTag(t: unknown): string | null {
  const s = String(t ?? "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, TAG_MAX);
  return s ? s : null;
}

/** Comparação tolerante: ignora espaços, "-", "/", "." e maiúsculas/minúsculas. */
export const chaveTag = (t: unknown) => (normTag(t) ?? "").replace(/[\s\-/._]/g, "");

/** "ABC1D23 · TAG 1234" — rótulo do veículo em listas, PDFs e formulários. */
export function rotuloVeiculo(placa: string | null | undefined, tag: string | null | undefined, modelo?: string | null) {
  const t = normTag(tag);
  return [placa ?? "—", t ? `TAG ${t}` : null, modelo || null].filter(Boolean).join(" · ");
}

/** A busca encontra a TAG digitada (parte dela, sem diferenciar "-" ou espaço). */
export function buscaTemTag(tag: string | null | undefined, busca: string) {
  const b = chaveTag(busca);
  return !!b && chaveTag(tag).includes(b);
}

/** Outros veículos ativos que já usam a mesma TAG (aviso antes de salvar). */
export function tagsRepetidas<T extends { id: string; tag_cliente?: string | null; ativo?: boolean }>(tag: string | null | undefined, frota: T[], ignorarId?: string | null): T[] {
  const k = chaveTag(tag);
  if (!k) return [];
  return frota.filter((v) => v.id !== ignorarId && v.ativo !== false && chaveTag(v.tag_cliente) === k);
}
