import { NEXT_STEP } from "@/lib/measurement-flow";

/** Etapas da medição em que a pessoa pode agir (segue o mesmo mapa de papéis da tela de medições). */
export function etapasMedicaoDaPessoa(papeis: readonly string[]): string[] {
  return Object.entries(NEXT_STEP)
    .filter(([de, p]) => de !== "rascunho" && p.roles.some((r) => papeis.includes(r)))
    .map(([de]) => de);
}

/** Avaliações de preço que ainda esperam conferência humana. */
export function avaliacoesPendentes<T extends { id: string }>(avaliacoes: T[], decididas: Iterable<string>): T[] {
  const d = new Set(decididas);
  return avaliacoes.filter((a) => !d.has(a.id));
}
