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
  escolhido: boolean; itens: ItemOrcamento[]; prazo_dias?: number | null; valor_desconto?: number; valor_frete?: number;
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

/**
 * Valores do orçamento: itens mandam; sem itens, usa peças/serviços informados (ou só o total, sem desconto).
 * total = peças + serviços − desconto + frete. `diferenca` = total impresso − total calculado.
 */
export function valoresOrcamento(
  itens: ItemOrcamento[],
  informado: { pecas?: number | null; servicos?: number | null; total?: number | null; desconto?: number | null; frete?: number | null },
) {
  const desconto = Math.max(0, r2(num(informado.desconto))), frete = Math.max(0, r2(num(informado.frete)));
  const decl = informado.total != null && num(informado.total) > 0 ? r2(num(informado.total)) : null;
  if (itens.length) {
    const t = totaisCompra(itens);
    const total = r2(t.total - desconto + frete);
    return { pecas: t.pecas, servicos: t.servicos, bruto: t.total, desconto, frete, total, diferenca: decl == null ? 0 : r2(decl - total) };
  }
  const pecas = r2(num(informado.pecas)), servicos = r2(num(informado.servicos)), bruto = r2(pecas + servicos);
  const total = bruto > 0 ? r2(bruto - desconto + frete) : decl ?? 0;
  return { pecas, servicos, bruto, desconto: bruto > 0 ? desconto : 0, frete: bruto > 0 ? frete : 0, total, diferenca: 0 };
}

export type OrigemDesconto = "lido" | "diferenca" | "manual";
/**
 * Desconto e frete na leitura do orçamento. Desconto lido no arquivo vale; sem ele, quando o total impresso é menor
 * que a soma dos itens (+ frete), a diferença vira desconto ("diferenca"). Total impresso maior não vira frete sozinho
 * (pode ser item faltando): fica como sugestão.
 */
export function ajustesLidos(itens: ItemOrcamento[], lido: { valor_total?: number | null; valor_desconto?: number | null; valor_frete?: number | null }) {
  const bruto = totaisCompra(itens).total;
  const frete = Math.max(0, r2(num(lido.valor_frete)));
  const descLido = Math.max(0, r2(num(lido.valor_desconto)));
  if (descLido > 0) return { desconto: Math.min(descLido, bruto), frete, origem: "lido" as OrigemDesconto };
  const impresso = num(lido.valor_total);
  const dif = r2(bruto + frete - impresso);
  if (itens.length && impresso > 0 && dif > 0.009 && dif < bruto) return { desconto: dif, frete, origem: "diferenca" as OrigemDesconto };
  return { desconto: 0, frete, origem: null };
}

/** Sugestão para zerar a diferença com o total impresso: a menos = desconto; a mais = frete (o usuário confirma). */
export function sugestaoAjuste(v: { desconto: number; frete: number; diferenca: number; bruto: number }): { campo: "desconto" | "frete"; valor: number } | null {
  if (Math.abs(v.diferenca) < 0.01) return null;
  if (v.diferenca < 0) { const d = r2(v.desconto - v.diferenca); return d <= v.bruto ? { campo: "desconto", valor: d } : null; }
  return { campo: "frete", valor: r2(v.frete + v.diferenca) };
}

/** Motivo que impede salvar desconto/frete, ou null. Mesma regra do banco (desconto ≤ peças + serviços, nada negativo). */
export function validarAjustes(bruto: number, desconto: number, frete: number): string | null {
  if (desconto < 0 || frete < 0) return "Desconto e frete não podem ser negativos.";
  if (desconto > r2(bruto) + 0.001) return "O desconto não pode ser maior que o valor das peças e serviços.";
  return null;
}

/** Totais da ordem de compra com o desconto e o frete aprovados. */
export function totaisOrdemCompra(itens: Pick<ItemOrcamento, "tipo" | "quantidade" | "valor_unitario">[], desconto: number | null | undefined, frete: number | null | undefined) {
  const t = totaisCompra(itens), d = Math.max(0, r2(num(desconto))), f = Math.max(0, r2(num(frete)));
  return { pecas: t.pecas, servicos: t.servicos, bruto: t.total, desconto: d, frete: f, total: r2(t.total - d + f) };
}

// ---------- Indicadores de desconto e frete aprovados ----------
export type OcPainel = {
  id: string; numero: number; placa?: string | null; contract_id: string | null; status: string; oc_emitida_em: string | null;
  fornecedor: string | null; bruto: number; desconto: number; frete: number;
};
type Soma = { os: number; bruto: number; desconto: number; frete: number; comDesconto: number; comFrete: number };
const soma = (): Soma => ({ os: 0, bruto: 0, desconto: 0, frete: 0, comDesconto: 0, comFrete: 0 });
const fechar = (s: Soma) => ({
  ...s, bruto: r2(s.bruto), desconto: r2(s.desconto), frete: r2(s.frete), liquido: r2(s.bruto - s.desconto + s.frete),
  pctDesconto: s.bruto > 0 ? s.desconto / s.bruto : null, pctFrete: s.bruto > 0 ? s.frete / s.bruto : null,
  descontoMedio: s.comDesconto ? r2(s.desconto / s.comDesconto) : null, freteMedio: s.comFrete ? r2(s.frete / s.comFrete) : null,
});
/**
 * Descontos e fretes aprovados = ordens de compra emitidas (orçamento escolhido) de O.S. não canceladas.
 * Mês = mês da emissão da OC. % desconto e % frete sobre o valor das peças e serviços (antes do desconto).
 */
export function indicadoresDescontoFrete(ocs: OcPainel[]) {
  const tot = soma(), mes = new Map<string, Soma>(), forn = new Map<string, Soma>();
  const validas = ocs.filter((o) => o.oc_emitida_em && o.status !== "cancelada");
  for (const o of validas) {
    const m = o.oc_emitida_em!.slice(0, 7), f = o.fornecedor?.trim() || "Sem fornecedor";
    if (!mes.has(m)) mes.set(m, soma());
    if (!forn.has(f)) forn.set(f, soma());
    for (const s of [tot, mes.get(m)!, forn.get(f)!]) {
      s.os++; s.bruto += num(o.bruto); s.desconto += num(o.desconto); s.frete += num(o.frete);
      if (num(o.desconto) > 0) s.comDesconto++;
      if (num(o.frete) > 0) s.comFrete++;
    }
  }
  return {
    totais: fechar(tot),
    porMes: [...mes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, s]) => ({ mes: m, ...fechar(s) })),
    porFornecedor: [...forn.entries()].map(([f, s]) => ({ fornecedor: f, ...fechar(s) })).sort((a, b) => b.desconto - a.desconto || b.frete - a.frete || a.fornecedor.localeCompare(b.fornecedor)),
    lista: validas.filter((o) => num(o.desconto) > 0 || num(o.frete) > 0).sort((a, b) => (b.oc_emitida_em ?? "").localeCompare(a.oc_emitida_em ?? "")),
  };
}

/** Peças da ordem de compra sem foto de antes ou de depois. */
export function pecasSemFoto(itens: Pick<ItemCompra, "id" | "tipo" | "descricao">[], fotos: FotoOs[]) {
  return itens.filter((i) => i.tipo === "peca").map((i) => ({
    id: i.id, descricao: i.descricao,
    antes: fotos.some((f) => f.compra_item_id === i.id && f.momento === "antes"),
    depois: fotos.some((f) => f.compra_item_id === i.id && f.momento === "depois"),
  })).filter((p) => !p.antes || !p.depois);
}
