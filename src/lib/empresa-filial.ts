// Browser-safe: qual empresa do grupo (NRT ou LOG) é dona de uma filial, pela raiz do CNPJ.
export type Empresa = "NRT" | "LOG";
const RAIZ: Record<string, Empresa> = { "83368837": "NRT", "30181350": "LOG" };
export function empresaDoCnpj(cnpj: string | null | undefined): Empresa | null {
  return RAIZ[(cnpj ?? "").replace(/\D/g, "").slice(0, 8)] ?? null;
}
/** Consolidado ("TODAS") mostra tudo, inclusive registros sem filial; NRT/LOG só os da própria empresa. */
export function noEscopoEmpresa(sel: Empresa | "TODAS", empresa: Empresa | null): boolean {
  return sel === "TODAS" || empresa === sel;
}
