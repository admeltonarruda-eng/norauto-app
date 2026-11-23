/** Sugestões de colaborador do cadastro para uma pessoa da folha (browser-safe). Nunca grava: a pessoa confirma. */
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const tk = (s: string) => sem(s).split(" ").filter((t) => t.length > 2);

export type Cadastro = { id: string; nome: string; matricula: string | null; empresa: string | null; ativo: boolean | null };

export function sugerirCadastro<C extends Cadastro>(p: { nome: string; matricula: string; empresa: string }, cads: C[], max = 3) {
  const a = tk(p.nome);
  return cads.map((c) => {
    const b = tk(c.nome);
    const comuns = a.filter((t) => b.includes(t)).length;
    const nomeIgual = sem(c.nome) === sem(p.nome);
    const mat = !!c.matricula && c.matricula.replace(/^0+/, "") === p.matricula.replace(/^0+/, "");
    const emp = !!c.empresa && sem(c.empresa).includes(sem(p.empresa));
    const primeiro = !!a[0] && a[0] === b[0];
    if (!nomeIgual && (comuns < 2 || !primeiro)) return null;
    const pontos = (nomeIgual ? 10 : 0) + comuns * 2 + (primeiro ? 2 : 0) + (mat ? 6 : 0) + (emp ? 1 : 0) + (c.ativo === false ? -3 : 0);
    const motivo = [nomeIgual ? "nome igual" : `${comuns} palavra(s) do nome`, mat ? "mesma matrícula" : "", c.ativo === false ? "inativo" : ""].filter(Boolean).join(" · ");
    return { c, pontos, motivo, forte: nomeIgual || (mat && comuns >= 2) };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((x, y) => y.pontos - x.pontos).slice(0, max);
}
