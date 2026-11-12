/** Relatório de divergências da fatura do posto, no mesmo formato do extrato enviado pelo fornecedor (browser-safe).
 *  O período do fechamento é o da fatura importada (ex.: 15/10 a 31/10), não o calendário do cadastro do posto. */
import { STATUS_LABEL, type Analise, type StatusLinha } from "./aprovacao-posto";
import { mesmoPosto } from "./fatura-posto";
import { periodosDoMes, type Periodicidade, type Periodo } from "./preco-medio";

export type FaturaResumo = {
  id: string; posto_id: string | null; emitente_nome: string | null; nota_fiscal: string | null;
  periodo_inicio: string | null; periodo_fim: string | null; total_valor: number | null; soma_linhas: number | null;
  qtd_linhas: number; created_at: string; arquivo_nome?: string | null;
};
export type PostoRef = { id: string; nome: string; fornecedor: string | null };
export type PeriodoFechamento = Periodo & { faturaId: string | null; nf: string | null };

const br = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const r2 = (n: number) => Math.round(n * 100) / 100;
const totalDe = (f: FaturaResumo) => Number(f.total_valor ?? f.soma_linhas ?? 0);

/** Faturas deste posto (pelo cadastro ou, sem posto vinculado, pelo nome do emitente). A mesma fatura importada duas vezes
 *  (mesmo período e total) aparece uma vez só: vale a vinculada ao posto, senão a mais recente. */
export function faturasDoPosto(faturas: FaturaResumo[], posto: PostoRef): FaturaResumo[] {
  const minhas = faturas.filter((f) => f.periodo_inicio && f.periodo_fim
    && (f.posto_id === posto.id || (!f.posto_id && (mesmoPosto(f.emitente_nome, posto.nome) || mesmoPosto(f.emitente_nome, posto.fornecedor)))));
  const porChave = new Map<string, FaturaResumo>();
  for (const f of minhas) {
    const k = `${f.periodo_inicio}|${f.periodo_fim}|${totalDe(f).toFixed(2)}`;
    const atual = porChave.get(k);
    const melhor = !atual
      || (f.posto_id === posto.id && atual.posto_id !== posto.id)
      || ((f.posto_id === posto.id) === (atual.posto_id === posto.id) && f.created_at > atual.created_at);
    if (melhor) porChave.set(k, f);
  }
  return [...porChave.values()].sort((a, b) => (b.periodo_inicio! < a.periodo_inicio! ? -1 : 1));
}

/** Períodos para escolher no mês: primeiro os das faturas que fecham no mês (período completo da nota), depois o calendário do cadastro. */
export function periodosComFatura(calendario: Periodo[], faturas: FaturaResumo[], mes: string): PeriodoFechamento[] {
  const daFatura: PeriodoFechamento[] = faturas
    .filter((f) => f.periodo_fim!.startsWith(mes))
    .map((f) => ({
      inicio: f.periodo_inicio!, fim: f.periodo_fim!, faturaId: f.id, nf: f.nota_fiscal,
      rotulo: `Fatura${f.nota_fiscal ? ` NF ${f.nota_fiscal}` : ""} (${br(f.periodo_inicio!)} a ${br(f.periodo_fim!)}) · período completo`,
    }));
  const cal = calendario
    .filter((c) => !daFatura.some((d) => d.inicio === c.inicio && d.fim === c.fim))
    .map((c) => ({ ...c, faturaId: null, nf: null }));
  return [...daFatura, ...cal];
}

/** Mês anterior (YYYY-MM). */
export const mesAnterior = (mes: string) => {
  const a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};

/** Períodos do seletor do posto: os do mês escolhido e também os do mês anterior (ex.: em novembro, as duas quinzenas de outubro
 *  continuam disponíveis para fechar a nota atrasada). `doMes` é só o mês escolhido, usado para o período padrão. */
export function periodosSelecionaveis(tipo: Periodicidade, mes: string, diaFechamento: number | null | undefined, faturas: FaturaResumo[]) {
  const ant = mesAnterior(mes);
  const calMes = periodosDoMes(tipo, mes, diaFechamento), calAnt = periodosDoMes(tipo, ant, diaFechamento);
  const doMes = periodosComFatura(calMes, faturas, mes);
  const vistos = new Set(doMes.map((p) => `${p.inicio}|${p.fim}`));
  const anteriores = periodosComFatura(calAnt, faturas, ant).filter((p) => !vistos.has(`${p.inicio}|${p.fim}`));
  return { doMes, lista: [...doMes, ...anteriores], calendario: [...calAnt, ...calMes] };
}

/** Período inicial: a fatura mais recente do mês; sem fatura, o fechamento de hoje; senão o último do mês. */
export function periodoPadrao(lista: PeriodoFechamento[], inicioHoje: string): PeriodoFechamento | undefined {
  return lista.find((p) => p.faturaId) ?? lista.find((p) => p.inicio === inicioHoje) ?? lista[lista.length - 1];
}

/** Aviso quando o posto fechou a nota num período diferente do cadastro (ex.: fatura 15/10–31/10 × 2ª quinzena 16/10–31/10). */
export function avisoPeriodoFatura(p: Pick<Periodo, "inicio" | "fim">, calendario: Periodo[]): string | null {
  const sobrepostos = calendario.filter((c) => c.inicio <= p.fim && c.fim >= p.inicio);
  if (sobrepostos.some((c) => c.inicio === p.inicio && c.fim === p.fim)) return null;
  if (!sobrepostos.length) return null;
  return `A nota do posto fecha de ${fd(p.inicio)} a ${fd(p.fim)}, diferente do fechamento do cadastro (${sobrepostos.map((c) => c.rotulo).join(" + ")}). A conferência usa o período completo da nota.`;
}

/** O que o sistema tem no período da fatura: lançamentos internos que casaram com linhas da fatura + os lançados e não faturados. */
export function sistemaDaFatura(a: Pick<Analise, "linhas" | "soInterno">) {
  const vistos = new Set<string>();
  let litros = 0, valor = 0;
  for (const l of a.linhas) {
    const x = l.planilha ?? l.motorista;
    if (!x || vistos.has(x.id)) continue;
    vistos.add(x.id); litros += x.litros; valor += x.valor_total;
  }
  for (const x of a.soInterno) { if (vistos.has(x.id)) continue; vistos.add(x.id); litros += x.litros; valor += x.valor_total; }
  return { qtd: vistos.size, litros: r2(litros), valor: r2(valor) };
}

export type LinhaRelatorio = {
  linha: number; data: string | null; motorista: string | null; placa: string; km: number | null; cupom: string | null;
  produto: string | null; qtde: number; preco: number | null; total: number;
  fonte: "Planilha" | "Motorista" | null; sistemaLitros: number | null; sistemaValor: number | null;
  difLitros: number | null; difValor: number | null;
  status: StatusLinha; situacao: string; motivos: string; contestar: number;
  marca: "ok" | "observacao" | "divergencia";
};

/** Linhas na ordem do extrato do fornecedor, com o que o sistema tem para cada uma e o motivo da divergência. */
export function linhasRelatorio(a: Pick<Analise, "linhas">): LinhaRelatorio[] {
  return a.linhas.slice().sort((x, y) => x.linha - y.linha).map((l) => {
    const interno = l.planilha ?? l.motorista;
    const fonte = l.planilha ? "Planilha" : l.motorista ? "Motorista" : null;
    const grave = l.status !== "confere" || l.inconsistencias.some((i) => i.severidade !== "baixa");
    const marca = grave ? "divergencia" : l.inconsistencias.length ? "observacao" : "ok";
    return {
      linha: l.linha, data: l.data, motorista: l.motorista_fatura ?? null, placa: l.placa, km: l.km, cupom: l.cupom,
      produto: l.produto, qtde: l.litros, preco: l.preco, total: l.valor, fonte,
      sistemaLitros: interno ? interno.litros : null, sistemaValor: interno ? interno.valor_total : null,
      difLitros: interno ? r2(l.litros - interno.litros) : null, difValor: interno ? r2(l.valor - interno.valor_total) : null,
      status: l.status, situacao: marca === "observacao" ? "Confere (com observação)" : STATUS_LABEL[l.status],
      motivos: l.inconsistencias.map((i) => i.motivo).join(" "), contestar: l.contestar, marca,
    };
  });
}

/** Resumo por produto igual ao rodapé do extrato do posto: uma linha por descrição e preço unitário, na ordem em que aparecem. */
export function resumoProdutosFornecedor(linhas: Pick<LinhaRelatorio, "produto" | "preco" | "qtde" | "total" | "status">[]) {
  const g = new Map<string, { descricao: string; preco: number | null; qtde: number; total: number; linhas: number }>();
  for (const l of linhas) {
    if (l.status === "repetida") continue;
    const desc = (l.produto ?? "Não informado").trim();
    const k = `${desc}|${l.preco == null ? "" : l.preco.toFixed(3)}`;
    const x = g.get(k) ?? { descricao: desc, preco: l.preco, qtde: 0, total: 0, linhas: 0 };
    x.qtde += l.qtde; x.total += l.total; x.linhas++;
    g.set(k, x);
  }
  return [...g.values()].map((x) => ({ ...x, qtde: Math.round(x.qtde * 1000) / 1000, total: r2(x.total) }));
}

/** Totais do rodapé do relatório (mesmos da conferência de aprovação). */
export function totaisRelatorio(a: Pick<Analise, "totais" | "linhas" | "soInterno">) {
  const t = a.totais;
  const linhas = linhasRelatorio(a);
  return {
    totalExtrato: t.fatura, somaLinhas: t.somaLinhas, conferido: t.conferido, divergente: t.divergente, soFatura: t.soFatura,
    foraFrotaRepetido: r2(t.foraFrota + t.repetida), contestar: t.contestar, sugerido: t.sugeridoAprovar,
    qtdLinhas: linhas.length, qtdDivergencias: linhas.filter((l) => l.marca === "divergencia").length,
    qtdObservacoes: linhas.filter((l) => l.marca === "observacao").length, qtdNaoFaturado: a.soInterno.length,
    sistema: sistemaDaFatura(a),
  };
}
