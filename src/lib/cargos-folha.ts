/** Resumo de salários por cargo a partir da folha já importada (somente leitura). Browser-safe e testado. */
export type LinhaFolha = { cargo: string | null; salario_contratual: number | null; empresa: string };
export type Faixa = { titulo: string; min: number | null; max: number | null };
export type ResumoCargo = { cargo: string; empresas: string[]; pessoas: number; min: number | null; media: number | null; max: number | null; cadastrado: boolean; foraFaixa: number };
export const chaveCargo = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function resumirCargos(linhas: LinhaFolha[], faixas: Faixa[]): ResumoCargo[] {
  const f = new Map(faixas.map((x) => [chaveCargo(x.titulo), x]));
  const g = new Map<string, { nome: string; emp: Set<string>; s: number[]; n: number }>();
  for (const l of linhas) {
    const nome = (l.cargo ?? "").trim() || "Sem cargo informado";
    const k = chaveCargo(nome);
    const a = g.get(k) ?? { nome, emp: new Set(), s: [], n: 0 };
    a.n++; a.emp.add(l.empresa); if (l.salario_contratual != null && l.salario_contratual > 0) a.s.push(l.salario_contratual);
    g.set(k, a);
  }
  return [...g.entries()].map(([k, a]) => {
    const fx = f.get(k);
    const foraFaixa = fx ? a.s.filter((v) => (fx.min != null && v < fx.min) || (fx.max != null && v > fx.max)).length : 0;
    return { cargo: a.nome, empresas: [...a.emp].sort(), pessoas: a.n, min: a.s.length ? Math.min(...a.s) : null, media: a.s.length ? a.s.reduce((x, y) => x + y, 0) / a.s.length : null, max: a.s.length ? Math.max(...a.s) : null, cadastrado: !!fx, foraFaixa };
  }).sort((x, y) => y.pessoas - x.pessoas || x.cargo.localeCompare(y.cargo));
}
