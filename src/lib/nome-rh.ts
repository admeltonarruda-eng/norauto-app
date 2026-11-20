// Nome resumido do RH para telas, indicadores, PDF e Excel (browser-safe, síncrono).
// O cadastro é carregado uma vez pelo app (ColaboradorNome/CarregarCadastroRh); sem cadastro, só padroniza o próprio texto.
import { normNome, type ColabRef } from "./colaborador-vinculo";
import { nomeCompletoPadrao, nomeCurto, resolverNome } from "./nome-colaborador";

let colabs: ColabRef[] = [];
let porNorm = new Map<string, ColabRef>();

export function definirCadastroRh(lista: ColabRef[], apelidos: { nome_norm: string; colaborador_id: string }[] = []) {
  colabs = lista;
  const porId = new Map(lista.map((c) => [c.id, c]));
  porNorm = new Map(lista.map((c) => [normNome(c.nome), c]));
  for (const a of apelidos) { const c = porId.get(a.colaborador_id); if (c) porNorm.set(a.nome_norm, c); }
}

/** Nome resumido (primeiro + último) do RH; texto vazio vira o valor `vazio`. */
export function nomeRh(nome: string | null | undefined, vazio = "—"): string {
  if (!nome || !nome.trim()) return vazio;
  return colabs.length ? resolverNome(nome, colabs, porNorm).curto : nomeCurto(nome);
}

/** Nome completo do RH (para dados vinculados, assinaturas e colunas de detalhe). */
export function nomeRhCompleto(nome: string | null | undefined, vazio = "—"): string {
  if (!nome || !nome.trim()) return vazio;
  return colabs.length ? resolverNome(nome, colabs, porNorm).completo : nomeCompletoPadrao(nome);
}
