/** Regras do Fluxo de Caixa (browser-safe e testado): classificação no plano de contas, realizado × previsto, saldos diários,
 *  projeção, DFC mensal, movimentos entre empresas e indicadores do processo. Nada aqui grava dados. */
import { CONTA_POR_CODIGO, PLANO_CONTAS, REGRAS } from "./fluxo-caixa-plano";
import { normTexto, type Tipo } from "./fluxo-caixa-planilha";

export type Lanc = {
  empresa: string; origem_id: string; competencia: string; data: string; data_lida?: string | null;
  descricao: string | null; finalidade: string | null; finalidade_norm: string; tipo: Tipo; valor: number;
};
export type MapaRow = { finalidade_norm: string; tipo: Tipo; conta_codigo: string; situacao?: string };
export type Override = { empresa: string; origem_id: string; conta_codigo: string };
export type FonteClass = "lancamento" | "confirmada" | "entre_empresas" | "regra" | "historico" | "sem";
export type Classificacao = { conta: string | null; fonte: FonteClass; motivo: string };

export const FONTE_LABEL: Record<FonteClass, string> = {
  lancamento: "Ajustada no lançamento", confirmada: "Confirmada", entre_empresas: "Entre empresas (automática)",
  regra: "Sugestão pela finalidade", historico: "Aprendida do histórico", sem: "Sem classificação",
};
export const CONTA_ENTRE_EMPRESAS = "05.01.01.002";
export const EMPRESAS_NOME: Record<string, string> = { NRT: "Norauto Rent a Car", LOG: "Norauto Logística" };

const r2 = (n: number) => Math.round(n * 100) / 100;
export const assinado = (l: Pick<Lanc, "tipo" | "valor">) => (l.tipo === "entrada" ? l.valor : -l.valor);
export const realizado = (l: Pick<Lanc, "data">, hoje: string) => l.data <= hoje;

/** Sugestão pela finalidade digitada (regras do plano). */
export function sugerirPorRegra(finalidadeNorm: string, tipo: Tipo): string | null {
  for (const [rx, t, conta] of REGRAS) if ((t === null || t === tipo) && rx.test(finalidadeNorm)) return conta;
  return null;
}

/** Movimento entre NRT e LOG (empréstimo/transferência/estorno citando a outra empresa): some do consolidado de entradas e saídas. */
export function entreEmpresas(l: Pick<Lanc, "empresa" | "descricao" | "finalidade_norm">): boolean {
  const d = normTexto(l.descricao);
  if (!/EMPRESTIMO|TRANSFERENCIA|ESTORNO|DEVOLUCAO|^$/.test(l.finalidade_norm)) return false;
  if (l.empresa === "NRT") return /NORAUTO LOG|LOGISTICA/.test(d);
  if (l.empresa === "LOG") return /NORAUTO RENT|^NORAUTO( -|$)|\bNRT\b/.test(d);
  return false;
}

/** Contraparte = primeiro trecho da descrição ("CARLOS TEIXEIRA - EMPRESTIMO" → "CARLOS TEIXEIRA"). */
export function contraparte(descricao: string | null): string {
  return normTexto(String(descricao ?? "").split(/\s+-\s*|\s*-\s+|-(?=[A-Z])/)[0])
    .replace(/\s+(MEDICAO|NF|NFS|FAT|FATURA|REF|CT|CTT|CTR|CTE|PARCELA|PC)\b.*$/, "").replace(/\s+\d[\d\s/.]*$/, "");
}

/** Monta o classificador. Ordem: ajuste no lançamento → entre empresas → finalidade confirmada por uma pessoa → regra da finalidade
 *  → histórico da mesma contraparte (≥ 2 lançamentos e ≥ 60% numa conta, só de classificações confirmadas/regras) → sem. */
export function criarClassificador(mapa: MapaRow[], overrides: Override[], lancamentos: Lanc[]) {
  const mp = new Map(mapa.map((m) => [`${m.finalidade_norm}|${m.tipo}`, m.conta_codigo]));
  const ov = new Map(overrides.map((o) => [`${o.empresa}|${o.origem_id}`, o.conta_codigo]));
  const base = (l: Lanc): Classificacao => {
    const o = ov.get(`${l.empresa}|${l.origem_id}`);
    if (o) return { conta: o, fonte: "lancamento", motivo: "Conta escolhida para este lançamento." };
    // Entre empresas vem antes da finalidade confirmada: "EMPRÉSTIMO" confirmado como banco não pode levar junto o empréstimo NRT × LOG.
    if (entreEmpresas(l)) return { conta: CONTA_ENTRE_EMPRESAS, fonte: "entre_empresas", motivo: "Cita a outra empresa do grupo em empréstimo/transferência." };
    const c = mp.get(`${l.finalidade_norm}|${l.tipo}`);
    if (c) return { conta: c, fonte: "confirmada", motivo: `Finalidade "${l.finalidade_norm}" confirmada nesta conta.` };
    const s = l.finalidade_norm ? sugerirPorRegra(l.finalidade_norm, l.tipo) : null;
    if (s) return { conta: s, fonte: "regra", motivo: `Sugerida pela finalidade "${l.finalidade_norm}".` };
    return { conta: null, fonte: "sem", motivo: l.finalidade_norm ? `Finalidade "${l.finalidade_norm}" sem regra.` : "Planilha sem finalidade." };
  };
  // Aprendizado: o que a mesma contraparte costuma ser, a partir do que já está classificado.
  const hist = new Map<string, Map<string, number>>();
  for (const l of lancamentos) {
    const b = base(l);
    if (!b.conta || b.fonte === "entre_empresas") continue;
    const k = `${contraparte(l.descricao)}|${l.tipo}`;
    if (!k.startsWith("|")) {
      const m = hist.get(k) ?? new Map<string, number>();
      m.set(b.conta, (m.get(b.conta) ?? 0) + 1);
      hist.set(k, m);
    }
  }
  const aprendida = (l: Lanc): Classificacao | null => {
    const cp = contraparte(l.descricao);
    if (!cp) return null;
    const m = hist.get(`${cp}|${l.tipo}`);
    if (!m) return null;
    const tot = [...m.values()].reduce((a, b) => a + b, 0);
    const [conta, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n < 2 || n / tot < 0.6) return null;
    return { conta, fonte: "historico", motivo: `${n} de ${tot} lançamentos de "${cp}" estão nesta conta.` };
  };
  return (l: Lanc): Classificacao => {
    const b = base(l);
    return b.conta ? b : aprendida(l) ?? b;
  };
}

export type ResumoMes = {
  competencia: string; saldoInicial: number; entradas: number; saidas: number; resultado: number; saldoFinal: number;
  entradasRealizadas: number; saidasRealizadas: number; entradasPrevistas: number; saidasPrevistas: number; entreEmpresas: number; lancamentos: number;
};

/** Resumo por mês (competência = bloco da planilha). Entradas/saídas do consolidado não contam movimentos entre empresas; o saldo conta tudo. */
export function resumoMensal(lancs: Lanc[], saldoInicial: number, hoje: string, consolidado = false): ResumoMes[] {
  const por = new Map<string, Lanc[]>();
  for (const l of lancs) por.set(l.competencia, [...(por.get(l.competencia) ?? []), l]);
  let saldo = saldoInicial;
  return [...por.keys()].sort().map((competencia) => {
    const ls = por.get(competencia)!;
    const r: ResumoMes = { competencia, saldoInicial: r2(saldo), entradas: 0, saidas: 0, resultado: 0, saldoFinal: 0, entradasRealizadas: 0, saidasRealizadas: 0, entradasPrevistas: 0, saidasPrevistas: 0, entreEmpresas: 0, lancamentos: ls.length };
    let liquido = 0;
    for (const l of ls) {
      liquido += assinado(l);
      if (consolidado && entreEmpresas(l)) { r.entreEmpresas += l.valor; continue; }
      const real = realizado(l, hoje);
      if (l.tipo === "entrada") { r.entradas += l.valor; if (real) r.entradasRealizadas += l.valor; else r.entradasPrevistas += l.valor; }
      else { r.saidas += l.valor; if (real) r.saidasRealizadas += l.valor; else r.saidasPrevistas += l.valor; }
    }
    saldo += liquido;
    for (const k of ["entradas", "saidas", "entradasRealizadas", "saidasRealizadas", "entradasPrevistas", "saidasPrevistas", "entreEmpresas"] as const) r[k] = r2(r[k]);
    r.resultado = r2(liquido);
    r.saldoFinal = r2(saldo);
    return r;
  });
}

export type Dia = { data: string; entradas: number; saidas: number; saldo: number };
/** Saldo ao fim de cada dia com movimento. */
export function saldoDiario(lancs: Lanc[], saldoInicial: number): Dia[] {
  const por = new Map<string, { e: number; s: number }>();
  for (const l of lancs) {
    const d = por.get(l.data) ?? { e: 0, s: 0 };
    if (l.tipo === "entrada") d.e += l.valor; else d.s += l.valor;
    por.set(l.data, d);
  }
  let saldo = saldoInicial;
  return [...por.keys()].sort().map((data) => {
    const d = por.get(data)!;
    saldo += d.e - d.s;
    return { data, entradas: r2(d.e), saidas: r2(d.s), saldo: r2(saldo) };
  });
}

const addDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Saldo hoje e o que a planilha projeta nos próximos `dias` (menor saldo, dias negativos, necessidade de caixa). */
export function projecao(diario: Dia[], saldoInicial: number, hoje: string, dias = 30) {
  const ate = addDias(hoje, dias);
  const passado = diario.filter((d) => d.data <= hoje);
  const saldoHoje = passado.length ? passado[passado.length - 1].saldo : saldoInicial;
  const futuro = diario.filter((d) => d.data > hoje && d.data <= ate);
  let menor = { saldo: saldoHoje, data: hoje };
  for (const d of futuro) if (d.saldo < menor.saldo) menor = { saldo: d.saldo, data: d.data };
  return {
    saldoHoje, saldoFim: futuro.length ? futuro[futuro.length - 1].saldo : saldoHoje,
    entradas: r2(futuro.reduce((a, d) => a + d.entradas, 0)), saidas: r2(futuro.reduce((a, d) => a + d.saidas, 0)),
    menorSaldo: menor.saldo, dataMenor: menor.data, diasNegativos: futuro.filter((d) => d.saldo < 0).length,
    necessidadeCaixa: menor.saldo < 0 ? r2(-menor.saldo) : 0,
  };
}

export type LinhaDfc = { codigo: string; nome: string; nivel: number; valores: Record<string, number>; total: number };
/** DFC: valor líquido (entrada + / saída −) por conta e mês, somado para cima até a seção. Contas sem movimento ficam de fora. */
export function dfc(lancs: Lanc[], classificar: (l: Lanc) => Classificacao, filtro?: (l: Lanc) => boolean): { linhas: LinhaDfc[]; meses: string[]; semConta: Record<string, number> } {
  const meses = [...new Set(lancs.map((l) => l.competencia))].sort();
  const val = new Map<string, Record<string, number>>();
  const semConta: Record<string, number> = {};
  for (const l of lancs) {
    if (filtro && !filtro(l)) continue;
    const c = classificar(l).conta;
    const v = assinado(l);
    if (!c || !CONTA_POR_CODIGO.has(c)) { semConta[l.competencia] = r2((semConta[l.competencia] ?? 0) + v); continue; }
    const partes = c.split(".");
    for (let i = 1; i <= partes.length; i++) {
      const k = partes.slice(0, i).join(".");
      const m = val.get(k) ?? {};
      m[l.competencia] = (m[l.competencia] ?? 0) + v;
      val.set(k, m);
    }
  }
  const linhas = PLANO_CONTAS.filter((c) => val.has(c.codigo)).map((c) => {
    const v = val.get(c.codigo)!;
    for (const k of Object.keys(v)) v[k] = r2(v[k]);
    return { codigo: c.codigo, nome: c.nome, nivel: c.nivel, valores: v, total: r2(Object.values(v).reduce((a, b) => a + b, 0)) };
  });
  return { linhas, meses, semConta };
}

/** Banco da conta movimentada: o último trecho da descrição ("…-NF 3520-ITAÚ") ou "DÉBITO EM CONTA <BANCO>". */
const BANCOS: [RegExp, string][] = [
  [/ITAU/, "ITAÚ"], [/SANTANDER/, "SANTANDER"], [/\bBB\b|BANCO DO BRASIL|^BRASIL$/, "BRASIL"], [/\bBASA\b/, "BASA"], [/BRADESCO/, "BRADESCO"],
  [/DAYCOVAL/, "DAYCOVAL"], [/GRAFENO/, "GRAFENO"], [/\bCAIXA ECON|\bCEF\b/, "CAIXA"], [/SAFRA/, "SAFRA"],
];
export function bancoDoLancamento(descricao: string | null): string | null {
  const d = normTexto(descricao);
  if (!d) return null;
  const ult = d.split("-").map((s) => s.trim()).filter(Boolean).pop() ?? "";
  const debito = /DEBITO (EM CONTA|AUTOMATICO)\s+([A-Z ]+)/.exec(d)?.[2] ?? "";
  for (const alvo of [ult, debito]) {
    if (!alvo || alvo.length > 30) continue;
    for (const [rx, nome] of BANCOS) if (rx.test(alvo)) return nome;
  }
  return null;
}
/** Banco do bloco de saldos iniciais ("ITAÚ APLICAÇÃO", "ITAU LOGISTICA") → banco padrão. */
export function bancoPadrao(nome: string): string {
  const d = normTexto(nome);
  for (const [rx, n] of BANCOS) if (rx.test(d)) return n;
  return d;
}

export type Indicador = { chave: string; titulo: string; valor: string; ok: boolean; meta: string; detalhe: string };

/** Indicadores do processo (qualidade da informação, não do caixa). */
export function indicadoresProcesso(p: {
  lancs: Lanc[]; classificar: (l: Lanc) => Classificacao; mesesPlanilha: { empresa: string; competencia: string; total_receber_planilha: number | null; total_pagar_planilha: number | null }[];
  ultimaSync: string | null; agora: Date; quebras: { empresa: string; linha: number; diferenca: number }[];
}): Indicador[] {
  const n = p.lancs.length || 1;
  const cls = p.lancs.map(p.classificar);
  const comConta = cls.filter((c) => c.conta).length;
  const porPessoa = cls.filter((c) => c.fonte === "confirmada" || c.fonte === "lancamento").length;
  const semFin = p.lancs.filter((l) => !l.finalidade_norm).length;
  const corrigidas = p.lancs.filter((l) => l.data_lida && l.data_lida !== l.data).length;
  const semBanco = p.lancs.filter((l) => l.tipo === "entrada" && !bancoDoLancamento(l.descricao)).length;
  const entradas = p.lancs.filter((l) => l.tipo === "entrada").length || 1;
  const soma = new Map<string, { r: number; pg: number }>();
  for (const l of p.lancs) {
    const k = `${l.empresa}|${l.competencia}`;
    const s = soma.get(k) ?? { r: 0, pg: 0 };
    if (l.tipo === "entrada") s.r += l.valor; else s.pg += l.valor;
    soma.set(k, s);
  }
  const divergentes = p.mesesPlanilha.filter((m) => {
    const s = soma.get(`${m.empresa}|${m.competencia}`) ?? { r: 0, pg: 0 };
    return Math.abs((m.total_receber_planilha ?? 0) - s.r) > 1 || Math.abs((m.total_pagar_planilha ?? 0) - s.pg) > 1;
  });
  const horas = p.ultimaSync ? (p.agora.getTime() - Date.parse(p.ultimaSync)) / 36e5 : null;
  const pct = (x: number, t = n) => `${Math.round((x / t) * 1000) / 10}%`;
  return [
    { chave: "classificados", titulo: "Lançamentos com conta", valor: pct(comConta), ok: comConta === p.lancs.length, meta: "100%", detalhe: `${p.lancs.length - comConta} sem conta no plano.` },
    { chave: "confirmados", titulo: "Classificação confirmada por pessoa", valor: pct(porPessoa), ok: porPessoa / n >= 0.9, meta: "≥ 90%", detalhe: "O restante segue sugestão automática até alguém confirmar." },
    { chave: "sem_finalidade", titulo: "Sem finalidade na planilha", valor: String(semFin), ok: semFin === 0, meta: "0", detalhe: "Preencher a coluna FINALIDADE evita classificação por palpite." },
    { chave: "datas", titulo: "Datas com ano/mês digitado errado", valor: String(corrigidas), ok: corrigidas === 0, meta: "0", detalhe: "O sistema usa o mês do bloco; corrigir na planilha evita confusão." },
    { chave: "totais", titulo: "Meses com TOTAL GERAL diferente da soma", valor: String(divergentes.length), ok: divergentes.length === 0, meta: "0", detalhe: divergentes.length ? `Conferir: ${divergentes.map((m) => `${m.empresa} ${m.competencia.slice(5, 7)}/${m.competencia.slice(0, 4)}`).join(", ")}.` : "Totais da planilha conferem com os lançamentos." },
    { chave: "saldo", titulo: "Coluna SALDO da planilha quebrada", valor: String(p.quebras.length), ok: p.quebras.length === 0, meta: "0", detalhe: p.quebras.length ? p.quebras.map((q) => `${q.empresa}: a partir da linha ${q.linha} (diferença R$ ${q.diferenca.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`).join("; ") : "Saldo da planilha confere com o calculado." },
    { chave: "banco", titulo: "Recebimentos sem banco na descrição", valor: pct(semBanco, entradas), ok: semBanco / entradas <= 0.1, meta: "≤ 10%", detalhe: "Terminar a descrição com o banco (ex.: \"-ITAÚ\") permite a conciliação por banco." },
    { chave: "sync", titulo: "Última leitura da planilha", valor: horas == null ? "nunca" : horas < 1 ? "há menos de 1 h" : `há ${Math.floor(horas)} h`, ok: horas != null && horas <= 2, meta: "≤ 2 h", detalhe: "Leitura automática a cada hora." },
  ];
}

/** Parcela "x/y" na descrição ("PC 11/36", "PARCELA 3/16", "12/19"); ignora datas como 09/2026. */
export function parcelaDaDescricao(descricao: string | null): { atual: number; total: number } | null {
  const d = normTexto(descricao);
  const m = /(?:PARCELA|PARC|PC)\.?\s*(\d{1,3})\s*\/\s*(\d{1,3})(?!\d)/.exec(d) ?? /(?<![\d/])(\d{1,3})\s*\/\s*(\d{1,3})(?![\d/])/.exec(d);
  if (!m) return null;
  const atual = Number(m[1]), total = Number(m[2]);
  return atual >= 1 && total >= atual && total <= 240 ? { atual, total } : null;
}

export const CONTAS_DIVIDA = ["03.01.03", "04.01.02", "04.02.02", "04.03.02"];
export const ehDivida = (conta: string | null) => !!conta && CONTAS_DIVIDA.some((p) => conta === p || conta.startsWith(`${p}.`));

const CREDORES: [RegExp, string][] = [
  [/CARBANK/, "Carbank"], [/\bRCI\b/, "RCI"], [/VOLKS|VOLSK|\bVW\b/, "Volkswagen"], [/TOYOTA/, "Toyota"], [/STELLANTIS|FIDIS/, "Stellantis/Fidis"],
  [/\bCNH\b/, "CNH"], [/MERCEDES/, "Mercedes"], [/MONEY/, "Money"], [/SAFRA/, "Safra"], [/DAYCOVAL/, "Daycoval"], [/GRAFENO/, "Grafeno"],
  [/BRADESCO/, "Bradesco"], [/\bBASA\b/, "BASA"], [/SANTANDER|SATANDER/, "Santander"], [/FERRAZ/, "Ferraz (consórcio)"], [/CITI/, "Citibank"],
  [/ITAU|CONTA GARANTI|CAPITAL DE GIRO 200MIL/, "Itaú"], [/RODOBENS/, "Rodobens"], [/MONEO/, "Moneo"], [/CONSORCIO/, "Consórcio"], [/\bBB\b|BANCO DO BRASIL/, "Banco do Brasil"], [/CAIXA ECON|\bCEF\b/, "Caixa"],
  [/CARLOS TEIXEIRA/, "Carlos Teixeira (PF)"], [/RAFAEL (TEIXEIRA|TEXEIRA)|^RAFAEL\b/, "Rafael Teixeira (PF)"], [/NORAUTO LOG|LOGISTICA|NORAUTO RENT/, "Entre empresas"],
];
/** Credor (banco/financeira/pessoa) citado na descrição de uma parcela. */
export function credorDaDescricao(descricao: string | null): string {
  const d = normTexto(descricao);
  for (const [rx, n] of CREDORES) if (rx.test(d)) return n;
  return contraparte(descricao) || "(sem descrição)";
}

export type Divida = {
  /** séries = contratos ativos (descrições distintas pagas nos últimos 45 dias ou programadas). */
  credor: string; empresas: string[]; tipos: string[]; pagoAteHoje: number; programado: number; parcelas: number; series: number;
  saldoEstimado: number; seriesSemParcela: number; proximo: string | null;
};
/** Endividamento por credor a partir das saídas de financiamentos/empréstimos. Cada descrição sem o "x/y" é uma série (contrato);
 *  saldo estimado = Σ séries (parcelas restantes da última parcela vista × valor dela). Séries sem "x/y" não entram no saldo. */
export function endividamento(lancs: Lanc[], classificar: (l: Lanc) => Classificacao, hoje: string): Divida[] {
  const series = new Map<string, { credor: string; ult: { atual: number; total: number } | null; valor: number; ultimaData: string }>();
  const por = new Map<string, Divida & { _e: Set<string>; _t: Set<string> }>();
  for (const l of lancs) {
    if (l.tipo !== "saida") continue;
    const c = classificar(l).conta;
    if (!ehDivida(c)) continue;
    const credor = credorDaDescricao(l.descricao);
    const d = por.get(credor) ?? { credor, empresas: [], tipos: [], pagoAteHoje: 0, programado: 0, parcelas: 0, series: 0, saldoEstimado: 0, seriesSemParcela: 0, proximo: null, _e: new Set(), _t: new Set() };
    d.parcelas++;
    d._e.add(l.empresa);
    d._t.add(CONTA_POR_CODIGO.get(c!)?.nome ?? c!);
    if (realizado(l, hoje)) d.pagoAteHoje += l.valor;
    else { d.programado += l.valor; if (!d.proximo || l.data < d.proximo) d.proximo = l.data; }
    por.set(credor, d);
    const serie = `${l.empresa}|${normTexto(l.descricao).replace(/(PARCELA|PARC|PC)\.?\s*\d{1,3}\s*\/\s*\d{1,3}/g, "").replace(/(?<![\d/])\d{1,3}\s*\/\s*\d{1,3}(?![\d/])/g, "").replace(/[^A-Z0-9]+/g, " ").trim()}`;
    const p = parcelaDaDescricao(l.descricao);
    const sr = series.get(serie) ?? { credor, ult: null, valor: 0, ultimaData: l.data };
    if (l.data > sr.ultimaData) sr.ultimaData = l.data;
    if (p && (!sr.ult || p.atual >= sr.ult.atual)) { sr.ult = p; sr.valor = l.valor; }
    series.set(serie, sr);
  }
  // Só séries ainda ativas (última parcela há no máximo 45 dias ou futura): descrições antigas que mudaram de texto não somam saldo.
  const corte = addDias(hoje, -45);
  for (const sr of series.values()) {
    const d = por.get(sr.credor)!;
    if (sr.ultimaData < corte) continue;
    d.series++;
    if (sr.ult) d.saldoEstimado += (sr.ult.total - sr.ult.atual) * sr.valor; else d.seriesSemParcela++;
  }
  return [...por.values()].map(({ _e, _t, ...d }) => ({
    ...d, empresas: [..._e].sort(), tipos: [..._t].sort(), pagoAteHoje: r2(d.pagoAteHoje), programado: r2(d.programado), saldoEstimado: r2(d.saldoEstimado),
  })).sort((a, b) => b.pagoAteHoje + b.programado - (a.pagoAteHoje + a.programado));
}

export type FaixaAgenda = "vencido" | "hoje" | "7d" | "30d" | "depois";
/** Faixa de um compromisso futuro em relação a hoje (para contas a pagar e a receber). */
export function faixaAgenda(data: string, hoje: string): FaixaAgenda {
  if (data < hoje) return "vencido";
  if (data === hoje) return "hoje";
  if (data <= addDias(hoje, 7)) return "7d";
  if (data <= addDias(hoje, 30)) return "30d";
  return "depois";
}

/** Conciliação: soma dos extratos informados numa data × saldo calculado do fluxo ao fim daquela data. */
export function conciliar(diario: Dia[], saldoInicial: number, extratos: { banco: string; data: string; saldo_extrato: number }[]) {
  const datas = [...new Set(extratos.map((e) => e.data))].sort().reverse();
  return datas.map((data) => {
    const ex = extratos.filter((e) => e.data === data);
    const ant = diario.filter((d) => d.data <= data);
    const calculado = ant.length ? ant[ant.length - 1].saldo : saldoInicial;
    const extrato = r2(ex.reduce((a, e) => a + Number(e.saldo_extrato), 0));
    return { data, bancos: ex.length, extrato, calculado, diferenca: r2(extrato - calculado), confere: Math.abs(extrato - calculado) <= 1 };
  });
}

/** Números de nota citados na descrição ("…NF 3420-3427-3448…", "FAT 3875", "NF 3710 e 3764") — liga o recebimento à nota emitida. */
export function notasCitadas(descricao: string | null): string[] {
  const d = normTexto(descricao);
  const out = new Set<string>();
  for (const m of d.matchAll(/\b(?:NFS?E?|FAT|FATURA)\s*[:.Nº°]*\s*(\d{2,7}(?:\s*(?:-|,|\/|E)\s*\d{2,7})*)/g)) {
    for (const n of m[1].split(/\s*(?:-|,|\/|E)\s*/)) if (/^\d{2,7}$/.test(n)) out.add(String(Number(n)));
  }
  return [...out];
}

/** Empresa do fluxo (NRT/LOG) pela empresa Norauto do contrato; contrato das duas fica "NRT" (quem fatura na maioria). */
export function empresaDoContrato(empresaNorauto: string | null): "NRT" | "LOG" | null {
  const n = normTexto(empresaNorauto);
  if (!n) return null;
  if (n.includes("RENT")) return "NRT";
  if (n.includes("LOG")) return "LOG";
  return null;
}
