// Cotação, ordem de compra e fotos da O.S. (browser-safe, sem acesso ao banco).
// Regras: 3 ou mais orçamentos para escolher o fornecedor; orçamento que não é o menor exige justificativa.
// O banco repete as duas regras (trigger em manut_os_orcamentos).

export const MIN_ORCAMENTOS = 3;

export type TipoItemCompra = "peca" | "servico";
export type ItemOrcamento = {
  tipo: TipoItemCompra; codigo: string | null; descricao: string;
  quantidade: number; unidade: string | null; valor_unitario: number;
};
export type OrcamentoOs = {
  id: string; fornecedor: string; valor_total: number; valor_pecas: number; valor_servicos: number;
  escolhido: boolean; itens: ItemOrcamento[]; prazo_dias?: number | null;
};
export type FotoOs = { id: string; momento: "antes" | "depois"; compra_item_id: string | null };
export type ItemCompra = ItemOrcamento & { id: string };

const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown) => { const n = typeof v === "string" ? Number(v.replace(/\./g, "").replace(",", ".")) : Number(v); return Number.isFinite(n) ? n : 0; };

export const totalItem = (i: Pick<ItemOrcamento, "quantidade" | "valor_unitario">) => r2(num(i.quantidade) * num(i.valor_unitario));

/** Subtotais de peças e serviços e total da ordem de compra. */
export function totaisCompra(itens: Pick<ItemOrcamento, "tipo" | "quantidade" | "valor_unitario">[]) {
  let pecas = 0, servicos = 0;
  for (const i of itens) { const t = totalItem(i); if (i.tipo === "servico") servicos += t; else pecas += t; }
  return { pecas: r2(pecas), servicos: r2(servicos), total: r2(pecas + servicos) };
}

/** Orçamento de menor valor total (empate: o primeiro da lista). */
export function menorOrcamento<T extends Pick<OrcamentoOs, "valor_total">>(orcs: T[]): T | null {
  return orcs.reduce<T | null>((m, o) => (m == null || num(o.valor_total) < num(m.valor_total) ? o : m), null);
}

export function situacaoCotacao<T extends Pick<OrcamentoOs, "valor_total" | "escolhido">>(orcs: T[]) {
  const qtd = orcs.length;
  return { qtd, faltam: Math.max(0, MIN_ORCAMENTOS - qtd), podeEscolher: qtd >= MIN_ORCAMENTOS, escolhido: orcs.find((o) => o.escolhido) ?? null };
}

/** Diferença do orçamento escolhido para o menor (R$ e %), ou null se for o menor. */
export function acimaDoMenor(orcs: Pick<OrcamentoOs, "id" | "valor_total">[], id: string): { valor: number; pct: number } | null {
  const o = orcs.find((x) => x.id === id); const m = menorOrcamento(orcs);
  if (!o || !m || num(o.valor_total) <= num(m.valor_total)) return null;
  const valor = r2(num(o.valor_total) - num(m.valor_total));
  return { valor, pct: num(m.valor_total) > 0 ? valor / num(m.valor_total) : 0 };
}

/** Motivo que impede a escolha (mesma regra do banco), ou null quando pode escolher. */
export function validarEscolha(orcs: Pick<OrcamentoOs, "id" | "valor_total">[], id: string, justificativa: string | null | undefined): string | null {
  if (orcs.length < MIN_ORCAMENTOS) return `Anexe pelo menos ${MIN_ORCAMENTOS} orçamentos antes de escolher o fornecedor (há ${orcs.length}).`;
  if (!orcs.some((o) => o.id === id)) return "Orçamento não encontrado.";
  if (acimaDoMenor(orcs, id) && !justificativa?.trim()) return "Este orçamento não é o de menor valor: informe a justificativa da escolha.";
  return null;
}

/** Limpa o que a IA (ou o usuário) leu do orçamento: descarta linhas vazias e recalcula peças/serviços pelos itens. */
export function normalizarItens(itens: Partial<ItemOrcamento>[]): ItemOrcamento[] {
  return itens
    .map((i) => ({
      tipo: (i.tipo === "servico" ? "servico" : "peca") as TipoItemCompra,
      codigo: i.codigo?.toString().trim() || null,
      descricao: (i.descricao ?? "").toString().trim(),
      quantidade: num(i.quantidade) > 0 ? num(i.quantidade) : 1,
      unidade: i.unidade?.toString().trim().toUpperCase() || "UN",
      valor_unitario: Math.max(0, r2(num(i.valor_unitario))),
    }))
    .filter((i) => i.descricao);
}

/** Valores do orçamento: itens mandam; sem itens, usa os totais informados. `diferenca` = total informado − soma dos itens. */
export function valoresOrcamento(itens: ItemOrcamento[], informado: { pecas?: number | null; servicos?: number | null; total?: number | null }) {
  if (itens.length) {
    const t = totaisCompra(itens);
    const decl = informado.total != null && num(informado.total) > 0 ? num(informado.total) : null;
    return { ...t, diferenca: decl == null ? 0 : r2(decl - t.total) };
  }
  const pecas = r2(num(informado.pecas)), servicos = r2(num(informado.servicos));
  const total = informado.total != null && num(informado.total) > 0 ? r2(num(informado.total)) : r2(pecas + servicos);
  return { pecas, servicos, total, diferenca: 0 };
}

/** Peças da ordem de compra sem foto de antes ou de depois. */
export function pecasSemFoto(itens: Pick<ItemCompra, "id" | "tipo" | "descricao">[], fotos: FotoOs[]) {
  return itens.filter((i) => i.tipo === "peca").map((i) => ({
    id: i.id, descricao: i.descricao,
    antes: fotos.some((f) => f.compra_item_id === i.id && f.momento === "antes"),
    depois: fotos.some((f) => f.compra_item_id === i.id && f.momento === "depois"),
  })).filter((p) => !p.antes || !p.depois);
}
