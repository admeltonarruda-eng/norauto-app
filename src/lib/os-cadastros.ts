// Cadastros reaproveitáveis da O.S. (browser-safe): fornecedor/oficina, mecânico, líder de oficina e responsável Norauto.

export type TipoCadastroOs = "fornecedor" | "mecanico" | "lider" | "responsavel";
export type CadastroOs = { id: string; tipo: TipoCadastroOs; nome: string; contato: string | null; ativo: boolean; usos: number; ultimo_uso: string | null; cnpj?: string | null; pagamento_condicao?: string | null };
export type EntradaCadastro = { tipo: TipoCadastroOs; nome: string | null | undefined; contato?: string | null };

export const TIPOS_CADASTRO_OS: Record<TipoCadastroOs, { rotulo: string; plural: string; contato: string }> = {
  fornecedor: { rotulo: "Fornecedor / oficina", plural: "Fornecedores e oficinas", contato: "Telefone" },
  mecanico: { rotulo: "Mecânico executor", plural: "Mecânicos", contato: "Celular ou e-mail" },
  lider: { rotulo: "Líder de oficina", plural: "Líderes de oficina", contato: "Celular ou e-mail" },
  responsavel: { rotulo: "Responsável Norauto", plural: "Responsáveis Norauto", contato: "Celular ou e-mail" },
};

/** Mesma chave do banco: espaços repetidos viram um, sem diferença de maiúsculas. */
export const chaveNome = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Nomes válidos (2+ letras), sem repetir o mesmo nome do mesmo tipo — o que vai para o aprendizado. */
export function itensParaAprender(entradas: EntradaCadastro[]) {
  const vistos = new Set<string>();
  const out: { tipo: TipoCadastroOs; nome: string; contato: string | null }[] = [];
  for (const e of entradas) {
    const nome = (e.nome ?? "").replace(/\s+/g, " ").trim();
    if (nome.length < 2) continue;
    const k = `${e.tipo}|${chaveNome(nome)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ tipo: e.tipo, nome, contato: e.contato?.trim() || null });
  }
  return out;
}

/** Sugestões de um tipo: cadastros ativos (mais usados primeiro), depois nomes extras (ex.: colaboradores) que não foram excluídos. */
export function opcoesCadastro(lista: CadastroOs[], tipo: TipoCadastroOs, extras: string[] = []) {
  const doTipo = lista.filter((c) => c.tipo === tipo);
  const bloqueados = new Set(doTipo.map((c) => chaveNome(c.nome)));
  const ativos = doTipo.filter((c) => c.ativo)
    .sort((a, b) => b.usos - a.usos || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((c) => ({ nome: c.nome, contato: c.contato }));
  const vistos = new Set<string>();
  const resto = extras.filter((n) => {
    const k = chaveNome(n);
    if (!k || bloqueados.has(k) || vistos.has(k)) return false;
    vistos.add(k); return true;
  }).map((nome) => ({ nome, contato: null as string | null }));
  return [...ativos, ...resto];
}

/** Contato salvo para o nome escolhido (só de cadastro ativo). */
export function contatoDoCadastro(lista: CadastroOs[], tipo: TipoCadastroOs, nome: string | null | undefined) {
  const k = chaveNome(nome);
  if (!k) return null;
  return lista.find((c) => c.tipo === tipo && c.ativo && chaveNome(c.nome) === k)?.contato ?? null;
}
