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

// ---------- Ordem de compra com orçamentos completos ou parciais, de um ou mais fornecedores ----------
// Mesma regra da RPC `manut_os_aprovar_orcamentos`: cada fornecedor aprovado vira uma OC; parcial = só os itens marcados,
// com desconto proporcional ao valor escolhido e frete integral; total aprovado acima do menor orçamento exige justificativa.

export type OrcamentoAprovavel = OrcamentoOs & {
  valor_desconto?: number; valor_frete?: number; created_at?: string;
  itens_aprovados?: number[] | null; oc_numero?: string | null; oc_desconto?: number; oc_frete?: number;
};
/** orcamento_id → posições dos itens aprovados (orçamento sem itens: lista vazia = inteiro). */
export type SelecaoOrcamentos = Record<string, number[]>;

const mesmos = (a: number[] | null | undefined, b: number[]) => !!a && a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);

/** Posições válidas e ordenadas; orçamento sem itens sempre []. */
export function posicoesValidas(o: Pick<OrcamentoOs, "itens">, idx: number[]) {
  const n = o.itens?.length ?? 0;
  return n ? [...new Set(idx.filter((i) => Number.isInteger(i) && i >= 0 && i < n))].sort((a, b) => a - b) : [];
}

export function aprovacaoDe(o: Pick<OrcamentoOs, "itens">, idx: number[]): "completo" | "parcial" {
  const n = o.itens?.length ?? 0;
  return !n || posicoesValidas(o, idx).length >= n ? "completo" : "parcial";
}

/** Peças + serviços dos itens escolhidos (sem itens: o orçamento inteiro). */
export function brutoSelecionado(o: Pick<OrcamentoOs, "itens" | "valor_pecas" | "valor_servicos">, idx: number[]) {
  if (!o.itens?.length) return r2(num(o.valor_pecas) + num(o.valor_servicos));
  const sel = new Set(posicoesValidas(o, idx));
  return r2(o.itens.reduce((s, it, i) => (sel.has(i) ? s + totalItem(it) : s), 0));
}

/** Desconto e frete propostos para a OC deste fornecedor (mantém os já aprovados quando a seleção não mudou). */
export function ajustesPropostos(o: OrcamentoAprovavel, idx: number[]) {
  const sel = posicoesValidas(o, idx);
  const bruto = brutoSelecionado(o, sel);
  let desconto: number, frete: number;
  if (o.escolhido && mesmos(o.itens_aprovados, sel)) { desconto = num(o.oc_desconto); frete = num(o.oc_frete); }
  else if (aprovacaoDe(o, sel) === "completo") { desconto = num(o.valor_desconto); frete = num(o.valor_frete); }
  else {
    const base = num(o.valor_pecas) + num(o.valor_servicos);
    desconto = base > 0 ? r2((num(o.valor_desconto) * bruto) / base) : 0; frete = num(o.valor_frete);
  }
  desconto = Math.min(r2(desconto), bruto);
  return { bruto, desconto, frete: r2(frete), total: r2(bruto - desconto + frete) };
}

const chaveItem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/** Resumo da seleção: uma OC por fornecedor, total aprovado, comparação com o menor orçamento e itens repetidos entre fornecedores. */
export function resumoSelecao<T extends OrcamentoAprovavel>(orcs: T[], sel: SelecaoOrcamentos, numeroOs?: number) {
  const ordenados = [...orcs].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  const escolhidos = ordenados.filter((o) => sel[o.id] !== undefined);
  const fornecedores = escolhidos.map((o, i) => {
    const idx = posicoesValidas(o, sel[o.id]);
    return { orc: o, idx, aprovacao: aprovacaoDe(o, idx), qtdItens: o.itens?.length ? idx.length : 0, qtdTotal: o.itens?.length ?? 0,
      oc: numeroOc(numeroOs, i + 1, escolhidos.length), ...ajustesPropostos(o, idx) };
  });
  const total = r2(fornecedores.reduce((s, f) => s + f.total, 0));
  const menor = menorOrcamento(orcs);
  const acima = menor && fornecedores.length && total > num(menor.valor_total) + 0.009
    ? { valor: r2(total - num(menor.valor_total)), pct: num(menor.valor_total) > 0 ? (total - num(menor.valor_total)) / num(menor.valor_total) : 0 } : null;
  const vistos = new Map<string, Set<string>>();
  for (const f of fornecedores) for (const i of f.idx) {
    const k = chaveItem(f.orc.itens[i]?.descricao ?? ""); if (!k) continue;
    vistos.set(k, (vistos.get(k) ?? new Set()).add(f.orc.fornecedor));
  }
  const repetidos = [...vistos.entries()].filter(([, s]) => s.size > 1).map(([k]) => k);
  return { fornecedores, total, menor, acima, exigeJustificativa: !!acima, repetidos };
}

/** Motivo que impede aprovar a seleção (mesma regra da RPC), ou null. Seleção vazia = retirar a aprovação. */
export function validarSelecao(orcs: OrcamentoAprovavel[], sel: SelecaoOrcamentos, justificativa: string | null | undefined): string | null {
  const ids = Object.keys(sel);
  if (!ids.length) return null;
  if (orcs.length < MIN_ORCAMENTOS) return `Anexe pelo menos ${MIN_ORCAMENTOS} orçamentos antes de escolher o fornecedor (há ${orcs.length}).`;
  for (const id of ids) {
    const o = orcs.find((x) => x.id === id);
    if (!o) return "Orçamento não encontrado.";
    if (o.itens?.length && !posicoesValidas(o, sel[id]).length) return `Selecione pelo menos um item do orçamento de ${o.fornecedor}.`;
  }
  if (resumoSelecao(orcs, sel).exigeJustificativa && !justificativa?.trim()) return "O total aprovado está acima do menor orçamento: informe a justificativa da escolha.";
  return null;
}

/** OC-<nº O.S.> com um fornecedor; OC-<nº O.S.>-1, -2… com vários (na ordem em que os orçamentos foram lançados). */
export function numeroOc(numeroOs: number | undefined, posicao: number, qtd: number) {
  if (numeroOs == null) return null;
  return qtd > 1 ? `OC-${numeroOs}-${posicao}` : `OC-${numeroOs}`;
}

/** Seleção atual (orçamentos já aprovados). */
export function selecaoAtual(orcs: OrcamentoAprovavel[]): SelecaoOrcamentos {
  return Object.fromEntries(orcs.filter((o) => o.escolhido).map((o) => [o.id, o.itens_aprovados ?? o.itens.map((_, i) => i)]));
}

/**
 * Ordem de compra separada por fornecedor aprovado (cada um com seu desconto/frete) + itens avulsos.
 * Sem fornecedor aprovado, os itens avulsos usam o desconto/frete gravados na O.S.
 */
export function gruposOrdemCompra<I extends Pick<ItemOrcamento, "tipo" | "quantidade" | "valor_unitario"> & { orcamento_id: string | null }, O extends OrcamentoAprovavel>(
  itens: I[], orcs: O[], osAjustes?: { desconto?: number | null; frete?: number | null },
) {
  const aprovados = orcs.filter((o) => o.escolhido).sort((a, b) => (a.oc_numero ?? "").localeCompare(b.oc_numero ?? "", "pt-BR", { numeric: true }));
  const ids = new Set(aprovados.map((o) => o.id));
  const grupos = aprovados.map((o) => {
    const its = itens.filter((i) => i.orcamento_id === o.id);
    return { orc: o as O | null, itens: its, aprovacao: aprovacaoDe(o, o.itens_aprovados ?? []), ...totaisOrdemCompra(its, o.oc_desconto, o.oc_frete) };
  });
  const avulsos = itens.filter((i) => !i.orcamento_id || !ids.has(i.orcamento_id));
  if (avulsos.length || !grupos.length) {
    const t = grupos.length ? totaisOrdemCompra(avulsos, 0, 0) : totaisOrdemCompra(avulsos, osAjustes?.desconto, osAjustes?.frete);
    grupos.push({ orc: null, itens: avulsos, aprovacao: "completo" as const, ...t });
  }
  const soma = (k: "pecas" | "servicos" | "bruto" | "desconto" | "frete" | "total") => r2(grupos.reduce((s, g) => s + g[k], 0));
  return { grupos, totais: { pecas: soma("pecas"), servicos: soma("servicos"), bruto: soma("bruto"), desconto: soma("desconto"), frete: soma("frete"), total: soma("total") } };
}
