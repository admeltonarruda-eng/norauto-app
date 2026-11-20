import type { Lanc } from "./fluxo-caixa";

export type IndicadorAlerta = "saldo_hoje" | "saldo_fim_mes" | "menor_saldo_30d" | "necessidade_caixa_30d";
export type Limites = Record<IndicadorAlerta, number>;

/** Sem configuração, os limites são os de sempre: saldo abaixo de R$ 0,00 e qualquer necessidade de caixa. */
export const LIMITES_PADRAO: Limites = { saldo_hoje: 0, saldo_fim_mes: 0, menor_saldo_30d: 0, necessidade_caixa_30d: 0 };

export const ROTULO_INDICADOR: Record<IndicadorAlerta, string> = {
  saldo_hoje: "Saldo hoje",
  saldo_fim_mes: "Saldo previsto no fim do mês",
  menor_saldo_30d: "Menor saldo nos próximos 30 dias",
  necessidade_caixa_30d: "Necessidade de caixa (30 dias)",
};

export function limitesDe(linhas: { indicador: string; limite: number | string }[] | null | undefined): Limites {
  const out = { ...LIMITES_PADRAO };
  for (const l of linhas ?? []) if (l.indicador in out && Number.isFinite(Number(l.limite))) out[l.indicador as IndicadorAlerta] = Number(l.limite);
  return out;
}

/** Saldos ficam vermelhos abaixo do limite; necessidade de caixa fica vermelha acima do limite. */
export function emAlerta(ind: IndicadorAlerta, valor: number, limites: Limites): boolean {
  const lim = limites[ind];
  return ind === "necessidade_caixa_30d" ? valor > lim : valor < lim;
}

/** Entradas e saídas que explicam o alerta, do maior valor para o menor. */
export function lancamentosDoAlerta(ind: IndicadorAlerta, lancs: Lanc[], hoje: string, dataMenor: string | null, ignorar: (l: Lanc) => boolean = () => false): Lanc[] {
  const comp = `${hoje.slice(0, 7)}-01`;
  const filtro = (l: Lanc) => {
    if (ignorar(l)) return false;
    if (ind === "saldo_hoje") return l.competencia === comp && l.data <= hoje;
    if (ind === "saldo_fim_mes") return l.competencia === comp;
    const ate = dataMenor ?? hoje;
    return ate > hoje ? l.data > hoje && l.data <= ate : l.competencia === comp && l.data <= hoje;
  };
  return lancs.filter(filtro).sort((a, b) => b.valor - a.valor);
}

export type GrupoMes = { competencia: string; entradas: number; saidas: number; itens: Lanc[] };

/** Agrupa lançamentos por mês (competência), em ordem cronológica, com totais de entradas e saídas. */
export function porMes(lancs: Lanc[]): GrupoMes[] {
  const m = new Map<string, GrupoMes>();
  for (const l of lancs) {
    const g = m.get(l.competencia) ?? { competencia: l.competencia, entradas: 0, saidas: 0, itens: [] };
    if (l.tipo === "entrada") g.entradas += l.valor; else g.saidas += l.valor;
    g.itens.push(l);
    m.set(l.competencia, g);
  }
  return [...m.values()].sort((a, b) => a.competencia.localeCompare(b.competencia))
    .map((g) => ({ ...g, entradas: Math.round(g.entradas * 100) / 100, saidas: Math.round(g.saidas * 100) / 100 }));
}

export type FiltroDetalhe = { empresa: string; tipo: "todos" | "entrada" | "saida"; de: string; ate: string };

/** Filtros do detalhamento: empresa ("TODAS" = todas), tipo e período (datas vazias = sem limite). */
export function filtrarDetalhe(lancs: Lanc[], f: FiltroDetalhe): Lanc[] {
  return lancs.filter((l) => (f.empresa === "TODAS" || l.empresa === f.empresa)
    && (f.tipo === "todos" || l.tipo === f.tipo)
    && (!f.de || l.data >= f.de) && (!f.ate || l.data <= f.ate));
}
