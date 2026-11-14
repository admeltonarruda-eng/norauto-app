// Custos de manutenção por contrato (peças, mão de obra, frete e desconto) — browser-safe, sem acesso ao banco.
// Fonte única: ordens de compra emitidas das O.S. (orçamento aprovado, completo ou parcial). Uma linha por fornecedor
// aprovado; itens sem fornecedor aprovado ficam numa linha própria. O.S. canceladas não contam.
// Período = dia de emissão da ordem de compra (horário de Brasília). Contrato = o gravado na O.S. na abertura.
// Total = peças + mão de obra − desconto + frete.

export type OsCustoIn = {
  id: string; numero: number; veiculo_id: string; contract_id: string | null; status: string; tipo: string;
  oc_emitida_em: string | null; oc_desconto: number | string | null; oc_frete: number | string | null; fornecedor: string | null;
};
export type ItemCustoIn = { os_id: string; orcamento_id: string | null; tipo: string; quantidade: number | string; valor_unitario: number | string };
export type AprovadoIn = { id: string; os_id: string; fornecedor: string; oc_desconto: number | string | null; oc_frete: number | string | null };

export type LinhaCusto = {
  chave: string; os_id: string; numero: number; veiculo_id: string; contract_id: string | null; tipo: string; status: string;
  /** Dia da emissão da OC no horário de Brasília (AAAA-MM-DD). */
  data: string; emitidaEm: string; fornecedor: string | null; pecas: number; maoObra: number; frete: number; desconto: number; total: number;
};

/** Dia (AAAA-MM-DD) de um instante no horário de Brasília — OC emitida às 22h do dia 31 conta no próprio mês. */
export function diaBrasilia(ts: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts.slice(0, 10) : d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function somaItens(its: ItemCustoIn[]) {
  let pecas = 0, maoObra = 0;
  for (const i of its) { const t = r2(num(i.quantidade) * num(i.valor_unitario)); if (i.tipo === "servico") maoObra += t; else pecas += t; }
  return { pecas: r2(pecas), maoObra: r2(maoObra) };
}

function linha(o: OsCustoIn, chave: string, fornecedor: string | null, its: ItemCustoIn[], desconto: unknown, frete: unknown): LinhaCusto {
  const s = somaItens(its);
  const d = Math.max(0, r2(num(desconto))), f = Math.max(0, r2(num(frete)));
  return { chave, os_id: o.id, numero: o.numero, veiculo_id: o.veiculo_id, contract_id: o.contract_id, tipo: o.tipo, status: o.status,
    data: diaBrasilia(o.oc_emitida_em!), emitidaEm: o.oc_emitida_em!, fornecedor, pecas: s.pecas, maoObra: s.maoObra, frete: f, desconto: d, total: r2(s.pecas + s.maoObra - d + f) };
}

/** Linhas de custo (uma por ordem de compra/fornecedor) das O.S. com OC emitida e não canceladas. */
export function linhasCustoOs(os: OsCustoIn[], itens: ItemCustoIn[], aprovados: AprovadoIn[]): LinhaCusto[] {
  const porOs = new Map<string, ItemCustoIn[]>();
  for (const i of itens) porOs.set(i.os_id, [...(porOs.get(i.os_id) ?? []), i]);
  const aprovPorOs = new Map<string, AprovadoIn[]>();
  for (const a of aprovados) aprovPorOs.set(a.os_id, [...(aprovPorOs.get(a.os_id) ?? []), a]);
  return os.filter((o) => o.oc_emitida_em && o.status !== "cancelada").flatMap((o) => {
    const its = porOs.get(o.id) ?? [];
    const fs = aprovPorOs.get(o.id) ?? [];
    if (!fs.length) return [linha(o, o.id, o.fornecedor, its, o.oc_desconto, o.oc_frete)];
    const ids = new Set(fs.map((f) => f.id));
    const linhas = fs.map((f) => linha(o, `${o.id}:${f.id}`, f.fornecedor, its.filter((x) => x.orcamento_id === f.id), f.oc_desconto, f.oc_frete));
    const avulsos = its.filter((x) => !x.orcamento_id || !ids.has(x.orcamento_id));
    return avulsos.length ? [...linhas, linha(o, `${o.id}:avulso`, null, avulsos, 0, 0)] : linhas;
  });
}

export type Totais = { os: number; ocs: number; pecas: number; maoObra: number; frete: number; desconto: number; total: number; custoMedioOs: number | null };
function totalizar(ls: LinhaCusto[]): Totais {
  const t = { pecas: 0, maoObra: 0, frete: 0, desconto: 0 };
  for (const l of ls) { t.pecas += l.pecas; t.maoObra += l.maoObra; t.frete += l.frete; t.desconto += l.desconto; }
  const os = new Set(ls.map((l) => l.os_id)).size;
  const total = r2(t.pecas + t.maoObra - t.desconto + t.frete);
  return { os, ocs: ls.length, pecas: r2(t.pecas), maoObra: r2(t.maoObra), frete: r2(t.frete), desconto: r2(t.desconto), total, custoMedioOs: os ? r2(total / os) : null };
}

/** Meses (AAAA-MM) entre duas datas AAAA-MM-DD, inclusive. */
export function mesesDoPeriodo(inicio: string, fim: string): string[] {
  const [a, b] = inicio <= fim ? [inicio, fim] : [fim, inicio];
  let [y, m] = a.slice(0, 7).split("-").map(Number);
  const out: string[] = [];
  const ate = b.slice(0, 7);
  for (;;) { const k = `${y}-${String(m).padStart(2, "0")}`; out.push(k); if (k >= ate || out.length > 240) break; m++; if (m > 12) { m = 1; y++; } }
  return out;
}

export type ContratoCusto = { id: string; contratada: string | null; numero_contrato: string | null; cnpj: string | null };
export type GrupoCusto = Totais & {
  contractId: string | null; nome: string; numero: string | null; cnpj: string | null; participacao: number | null;
  porMes: ({ mes: string } & Totais)[]; linhas: LinhaCusto[];
};

/**
 * Resumo do período: totais gerais, série mensal e um grupo por contrato (mais caro primeiro; "Sem contrato" por último).
 * Linhas fora do período ficam de fora. A soma dos contratos é sempre o total geral.
 */
export function resumoCustos(linhas: LinhaCusto[], inicio: string, fim: string, contratos: ContratoCusto[]) {
  const [a, b] = inicio <= fim ? [inicio, fim] : [fim, inicio];
  const dentro = linhas.filter((l) => l.data >= a && l.data <= b).sort((x, y) => x.data.localeCompare(y.data) || x.numero - y.numero);
  const meses = mesesDoPeriodo(a, b);
  const serie = (ls: LinhaCusto[]) => meses.map((mes) => ({ mes, ...totalizar(ls.filter((l) => l.data.startsWith(mes))) }));
  const totais = totalizar(dentro);
  const cMap = new Map(contratos.map((c) => [c.id, c]));
  const grupos = new Map<string, LinhaCusto[]>();
  for (const l of dentro) { const k = l.contract_id && cMap.has(l.contract_id) ? l.contract_id : ""; grupos.set(k, [...(grupos.get(k) ?? []), l]); }
  const porContrato: GrupoCusto[] = [...grupos.entries()].map(([k, ls]) => {
    const c = k ? cMap.get(k)! : null;
    const t = totalizar(ls);
    return { contractId: c?.id ?? null, nome: c?.contratada?.trim() || (c ? "Contrato sem nome" : "Sem contrato"), numero: c?.numero_contrato ?? null, cnpj: c?.cnpj ?? null,
      ...t, participacao: totais.total > 0 ? t.total / totais.total : null, porMes: serie(ls), linhas: ls };
  }).sort((x, y) => (x.contractId ? 0 : 1) - (y.contractId ? 0 : 1) || y.total - x.total || x.nome.localeCompare(y.nome, "pt-BR"));
  return { totais, porMes: serie(dentro), porContrato, linhas: dentro };
}
