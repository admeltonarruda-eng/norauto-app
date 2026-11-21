// Quando avisar o cliente por e-mail (browser-safe): só ao entrar em "próxima" ou "vencida", uma vez por situação.
export type SituacaoAviso = "proximo" | "vencido";
export function deveAvisar(situacao: string, jaAvisada: string | null): SituacaoAviso | null {
  if (situacao !== "proximo" && situacao !== "vencido") return null;
  if (jaAvisada === situacao || (jaAvisada === "vencido" && situacao === "proximo")) return null;
  return situacao;
}
export const primeiroEmail = (emails: string[] | null | undefined) => (emails ?? []).map((e) => e.trim().toLowerCase()).find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) ?? null;
