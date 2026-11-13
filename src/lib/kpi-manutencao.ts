// Indicadores de desempenho da manutenção (KPIs): tempo parado (MTTR), tempo até a liberação, tempo em cada etapa da
// esteira, disponibilidade da frota, backlog, preventiva × corretiva, MTBF, reincidência, pontualidade do agendamento e
// cumprimento do plano preventivo. Browser-safe e testado; a trajetória vem do histórico da esteira (manut_solicitacao_historico).
import type { SituacaoPlano } from "./manutencao";

export type EtapaKpi = { id: string; nome: string; ordem: number; tipo: string; ativo?: boolean };
export type SolicitacaoKpi = {
  id: string; numero: number; veiculo_id: string; placa: string; categoria: string; prioridade: string;
  created_at: string; concluida_em: string | null; etapa_id: string; os_id: string | null; data_agendada: string | null;
};
export type EventoKpi = { solicitacao_id: string; acao: string; para_etapa: string | null; created_at: string };
export type Segmento = { etapa: string; ordem: number; inicio: number; fim: number | null; horas: number; parado: boolean; espera: boolean };
export type Trajetoria = {
  sol: SolicitacaoKpi; segmentos: Segmento[]; situacao: "aberta" | "concluida" | "cancelada";
  etapaAtual: string; liberadaEm: number | null; horasTotal: number; horasParado: number;
};

/** Metas dos indicadores. Percentuais em fração (0,95 = 95%). Valores atuais ficam em manut_kpi_metas (editáveis no painel). */
export type Metas = {
  disponibilidade: number; preventiva: number; planoPreventivo: number; pontualidade: number;
  backlogDias: number; backlogMax: number; reincidenciaDias: number; reincidenciaMax: number;
};
/** Metas de referência (padrões de mercado para frotas) — usadas até alguém alterar e no botão "Restaurar padrão". */
export const METAS_PADRAO: Metas = {
  disponibilidade: 0.95, preventiva: 0.8, planoPreventivo: 0.95, pontualidade: 0.9,
  backlogDias: 7, backlogMax: 0, reincidenciaDias: 30, reincidenciaMax: 0,
};
/** @deprecated use METAS_PADRAO ou as metas carregadas do banco. */
export const METAS = METAS_PADRAO;

export type MetasRow = {
  disponibilidade: number | string; preventiva: number | string; plano_preventivo: number | string; pontualidade: number | string;
  backlog_dias: number; backlog_max: number; reincidencia_dias: number; reincidencia_max: number | string;
};
/** Linha do banco → metas; campo ausente/inválido cai no padrão. */
export function metasDoBanco(r: Partial<MetasRow> | null | undefined): Metas {
  const n = (v: unknown, d: number) => { const x = Number(v); return v == null || v === "" || !Number.isFinite(x) ? d : x; };
  const P = METAS_PADRAO;
  return {
    disponibilidade: n(r?.disponibilidade, P.disponibilidade), preventiva: n(r?.preventiva, P.preventiva),
    planoPreventivo: n(r?.plano_preventivo, P.planoPreventivo), pontualidade: n(r?.pontualidade, P.pontualidade),
    backlogDias: n(r?.backlog_dias, P.backlogDias), backlogMax: n(r?.backlog_max, P.backlogMax),
    reincidenciaDias: n(r?.reincidencia_dias, P.reincidenciaDias), reincidenciaMax: n(r?.reincidencia_max, P.reincidenciaMax),
  };
}
export function metasParaBanco(m: Metas): { [K in keyof MetasRow]: number } {
  return {
    disponibilidade: m.disponibilidade, preventiva: m.preventiva, plano_preventivo: m.planoPreventivo, pontualidade: m.pontualidade,
    backlog_dias: m.backlogDias, backlog_max: m.backlogMax, reincidencia_dias: m.reincidenciaDias, reincidencia_max: m.reincidenciaMax,
  };
}
/** Erros de validação (mesmos limites do banco): percentuais entre 1% e 100% (reincidência 0–100%), dias 1–365, quantidade 0–10000. */
export function validarMetas(m: Metas): string[] {
  const e: string[] = [];
  const pct = (v: number, nome: string, min = 0.01) => { if (!Number.isFinite(v) || v < min || v > 1) e.push(`${nome}: informe de ${min * 100}% a 100%.`); };
  const int = (v: number, nome: string, min: number, max: number) => { if (!Number.isInteger(v) || v < min || v > max) e.push(`${nome}: informe um número inteiro de ${min} a ${max}.`); };
  pct(m.disponibilidade, "Disponibilidade"); pct(m.preventiva, "Preventivas"); pct(m.planoPreventivo, "Plano preventivo"); pct(m.pontualidade, "Pontualidade");
  pct(m.reincidenciaMax, "Reincidência máxima", 0);
  int(m.backlogDias, "Dias da pendência antiga", 1, 365); int(m.backlogMax, "Pendências antigas toleradas", 0, 10000); int(m.reincidenciaDias, "Janela de reincidência", 1, 365);
  return e;
}
/** Situação de cada indicador frente às metas (null = sem dado para avaliar). */
export function avaliarMetas(m: Metas, v: {
  disponibilidade: number | null; pctPreventiva: number | null; planoPct: number | null; pontualidade: number | null;
  backlog: number; backlogAntigo: number; pctReincidencia: number | null;
}): Record<"disponibilidade" | "preventiva" | "planoPreventivo" | "pontualidade" | "backlog" | "reincidencia", boolean | null> {
  const min = (x: number | null, alvo: number) => (x == null ? null : x >= alvo - 1e-9);
  return {
    disponibilidade: min(v.disponibilidade, m.disponibilidade), preventiva: min(v.pctPreventiva, m.preventiva),
    planoPreventivo: min(v.planoPct, m.planoPreventivo), pontualidade: min(v.pontualidade, m.pontualidade),
    backlog: v.backlog ? v.backlogAntigo <= m.backlogMax : null,
    reincidencia: v.pctReincidencia == null ? null : v.pctReincidencia <= m.reincidenciaMax + 1e-9,
  };
}

const H = 3_600_000;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const t = (iso: string) => Date.parse(iso);

type InfoEtapa = { nome: string; ordem: number; terminal: "final" | "cancelada" | null; espera: boolean };
function infoEtapa(nome: string, etapas: EtapaKpi[]): InfoEtapa {
  const e = etapas.find((x) => norm(x.nome) === norm(nome));
  const n = norm(nome);
  const tipo = e?.tipo ?? (/cancel/.test(n) ? "cancelada" : /conclu|liberad|finaliz/.test(n) ? "final" : /solicit/.test(n) ? "inicial" : "normal");
  return {
    nome: e?.nome ?? nome, ordem: e?.ordem ?? 50,
    terminal: tipo === "final" ? "final" : tipo === "cancelada" ? "cancelada" : null,
    // Fila: o veículo ainda roda enquanto espera (Solicitada e Agendada).
    espera: tipo === "inicial" || /agend/.test(n),
  };
}

/**
 * Trajetória de uma solicitação na esteira: quanto tempo ficou em cada etapa, do pedido até a liberação 100%
 * (etapa final). Tempo parado = etapas de oficina (todas menos Solicitada e Agendada); prioridade urgente
 * (veículo parado) conta desde a solicitação. Etapa em andamento conta até "agora".
 */
export function trajetoria(sol: SolicitacaoKpi, eventos: EventoKpi[], etapas: EtapaKpi[], agora: number): Trajetoria {
  const evs = eventos.filter((e) => e.solicitacao_id === sol.id && e.para_etapa).sort((a, b) => t(a.created_at) - t(b.created_at));
  const inicial = etapas.filter((e) => e.tipo === "inicial").sort((a, b) => a.ordem - b.ordem)[0]?.nome ?? "Solicitada";
  const entradas: { nome: string; em: number }[] = [];
  if (evs[0]?.acao === "criada") entradas.push({ nome: evs.shift()!.para_etapa!, em: t(sol.created_at) });
  else entradas.push({ nome: inicial, em: t(sol.created_at) });
  for (const e of evs) entradas.push({ nome: e.para_etapa!, em: Math.max(t(e.created_at), entradas[entradas.length - 1].em) });
  const urgente = sol.prioridade === "urgente";
  const segmentos: Segmento[] = [];
  let situacao: Trajetoria["situacao"] = "aberta";
  let liberadaEm: number | null = null;
  let etapaAtual = entradas[0].nome;
  entradas.forEach((en, i) => {
    const info = infoEtapa(en.nome, etapas);
    etapaAtual = info.nome;
    if (info.terminal) { situacao = info.terminal === "final" ? "concluida" : "cancelada"; liberadaEm = info.terminal === "final" ? en.em : null; return; }
    situacao = "aberta"; liberadaEm = null;
    let fim: number | null = entradas[i + 1]?.em ?? null;
    // Dado antigo sem evento final, mas com data de conclusão.
    if (fim == null && sol.concluida_em) { fim = Math.max(t(sol.concluida_em), en.em); situacao = "concluida"; liberadaEm = fim; }
    segmentos.push({ etapa: info.nome, ordem: info.ordem, inicio: en.em, fim, horas: ((fim ?? agora) - en.em) / H, parado: urgente || !info.espera, espera: info.espera });
  });
  const horasTotal = segmentos.reduce((s, x) => s + x.horas, 0);
  const horasParado = segmentos.filter((x) => x.parado).reduce((s, x) => s + x.horas, 0);
  return { sol, segmentos, situacao, etapaAtual, liberadaEm, horasTotal, horasParado };
}

export type Periodo = { inicio: number; fim: number };
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
export function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b), m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}
const clip = (ini: number, fim: number, p: Periodo) => Math.max(0, Math.min(fim, p.fim) - Math.max(ini, p.inicio)) / H;

export type LinhaEtapa = { etapa: string; ordem: number; passagens: number; mediaH: number | null; maxH: number | null; agora: number; idadeMediaAgoraH: number | null; parado: boolean };
export type IndicadoresEsteira = {
  liberadas: number; tempoMedioParadoH: number | null; medianaParadoH: number | null; tempoMedioLiberacaoH: number | null;
  etapas: LinhaEtapa[]; gargalo: string | null;
  backlog: number; backlogIdadeMediaH: number | null; backlogAntigo: number; paradosAgora: number;
  horasParadoPeriodo: number; disponibilidade: number | null;
  agendadas: number; agendadasNoPrazo: number; pontualidade: number | null;
};

/** Indicadores da esteira no período; veiculos = frota ativa considerada (base da disponibilidade). */
export function indicadoresEsteira(trajs: Trajetoria[], etapas: EtapaKpi[], p: Periodo, agora: number, veiculos: number, metas: Pick<Metas, "backlogDias"> = METAS_PADRAO): IndicadoresEsteira {
  const ativas = trajs.filter((x) => x.situacao !== "cancelada");
  const lib = ativas.filter((x) => x.situacao === "concluida" && x.liberadaEm != null && x.liberadaEm >= p.inicio && x.liberadaEm <= p.fim);
  const porEtapa = new Map<string, LinhaEtapa & { _h: number[]; _a: number[] }>();
  const linha = (s: Segmento) => {
    let l = porEtapa.get(s.etapa);
    if (!l) { l = { etapa: s.etapa, ordem: s.ordem, passagens: 0, mediaH: null, maxH: null, agora: 0, idadeMediaAgoraH: null, parado: s.parado, _h: [], _a: [] }; porEtapa.set(s.etapa, l); }
    return l;
  };
  for (const e of etapas) if (e.ativo !== false && e.tipo !== "final" && e.tipo !== "cancelada") {
    const i = infoEtapa(e.nome, etapas);
    porEtapa.set(e.nome, { etapa: e.nome, ordem: e.ordem, passagens: 0, mediaH: null, maxH: null, agora: 0, idadeMediaAgoraH: null, parado: !i.espera, _h: [], _a: [] });
  }
  for (const x of ativas) for (const s of x.segmentos) {
    if (s.fim != null && s.fim >= p.inicio && s.fim <= p.fim) linha(s)._h.push(s.horas);
    else if (s.fim == null && x.situacao === "aberta") linha(s)._a.push(s.horas);
  }
  const linhas: LinhaEtapa[] = [...porEtapa.values()].map(({ _h, _a, ...l }) => ({
    ...l, passagens: _h.length, mediaH: media(_h), maxH: _h.length ? Math.max(..._h) : null, agora: _a.length, idadeMediaAgoraH: media(_a),
  })).sort((a, b) => a.ordem - b.ordem || a.etapa.localeCompare(b.etapa));
  const gargalo = [...linhas].filter((l) => l.mediaH != null).sort((a, b) => b.mediaH! - a.mediaH!)[0]?.etapa ?? null;

  const abertas = ativas.filter((x) => x.situacao === "aberta");
  const idade = abertas.map((x) => (agora - t(x.sol.created_at)) / H);
  const ate = Math.min(p.fim, agora);
  const horasParadoPeriodo = ativas.reduce((s, x) => s + x.segmentos.filter((g) => g.parado).reduce((a, g) => a + clip(g.inicio, g.fim ?? agora, { inicio: p.inicio, fim: ate }), 0), 0);
  const horasPeriodo = Math.max(0, ate - p.inicio) / H;

  // Pontualidade: saiu da fila (entrou na oficina ou foi liberada) até o fim do dia agendado.
  let agendadas = 0, noPrazo = 0;
  for (const x of ativas) {
    if (!x.sol.data_agendada) continue;
    const limite = Date.parse(`${x.sol.data_agendada}T23:59:59`);
    const saida = x.segmentos.find((g) => !g.espera)?.inicio ?? x.liberadaEm;
    const ref = saida ?? (limite < agora ? agora : null);
    if (ref == null || ref < p.inicio || ref > p.fim) continue;
    agendadas++;
    if (saida != null && saida <= limite) noPrazo++;
  }

  return {
    liberadas: lib.length,
    tempoMedioParadoH: media(lib.map((x) => x.horasParado)), medianaParadoH: mediana(lib.map((x) => x.horasParado)),
    tempoMedioLiberacaoH: media(lib.map((x) => x.horasTotal)),
    etapas: linhas, gargalo,
    backlog: abertas.length, backlogIdadeMediaH: media(idade), backlogAntigo: idade.filter((h) => h > metas.backlogDias * 24).length,
    paradosAgora: new Set(abertas.filter((x) => x.segmentos[x.segmentos.length - 1]?.parado).map((x) => x.sol.veiculo_id)).size,
    horasParadoPeriodo, disponibilidade: veiculos > 0 && horasPeriodo > 0 ? Math.max(0, 1 - horasParadoPeriodo / (veiculos * horasPeriodo)) : null,
    agendadas, agendadasNoPrazo: noPrazo, pontualidade: agendadas ? noPrazo / agendadas : null,
  };
}

export type EventoManut = { veiculo_id: string; em: number; tipo: "preventiva" | "corretiva" };
/** Eventos de manutenção: O.S. não canceladas + pedidos da esteira sem O.S. (Preventiva conta como preventiva, o resto como corretiva). */
export function eventosManutencao(os: { veiculo_id: string; tipo: string; status: string; aberta_em: string }[], trajs: Trajetoria[]): EventoManut[] {
  const out: EventoManut[] = os.filter((o) => o.status !== "cancelada").map((o) => ({ veiculo_id: o.veiculo_id, em: t(o.aberta_em), tipo: o.tipo === "corretiva" ? "corretiva" : "preventiva" }));
  for (const x of trajs) if (!x.sol.os_id && x.situacao !== "cancelada")
    out.push({ veiculo_id: x.sol.veiculo_id, em: t(x.sol.created_at), tipo: norm(x.sol.categoria) === "preventiva" ? "preventiva" : "corretiva" });
  return out.sort((a, b) => a.em - b.em);
}

export type IndicadoresConfiabilidade = {
  preventivas: number; corretivas: number; pctPreventiva: number | null; mtbfDias: number | null; reincidencias: number; pctReincidencia: number | null;
};
/**
 * Preventiva × corretiva, MTBF (dias de frota ÷ corretivas no período) e reincidência
 * (corretiva no mesmo veículo até N dias — meta reincidenciaDias — depois de outra corretiva, inclusive antes do período).
 */
export function indicadoresConfiabilidade(eventos: EventoManut[], p: Periodo, veiculos: number, agora: number, metas: Pick<Metas, "reincidenciaDias"> = METAS_PADRAO): IndicadoresConfiabilidade {
  const no = eventos.filter((e) => e.em >= p.inicio && e.em <= p.fim);
  const prev = no.filter((e) => e.tipo === "preventiva").length;
  const corr = no.filter((e) => e.tipo === "corretiva");
  const janela = metas.reincidenciaDias * 24 * H;
  const reinc = corr.filter((c) => eventos.some((o) => o !== c && o.tipo === "corretiva" && o.veiculo_id === c.veiculo_id && o.em < c.em && c.em - o.em <= janela)).length;
  const dias = Math.max(0, Math.min(p.fim, agora) - p.inicio) / (24 * H);
  return {
    preventivas: prev, corretivas: corr.length, pctPreventiva: prev + corr.length ? prev / (prev + corr.length) : null,
    mtbfDias: corr.length && veiculos ? (veiculos * dias) / corr.length : null,
    reincidencias: reinc, pctReincidencia: corr.length ? reinc / corr.length : null,
  };
}

/** Cumprimento do plano preventivo: planos em dia (não vencidos) ÷ planos previstos na frota ativa. */
export function cumprimentoPreventiva(situacoes: SituacaoPlano[]): { total: number; vencidas: number; pct: number | null } {
  const s = situacoes.filter((x) => x !== "concluido");
  const vencidas = s.filter((x) => x === "vencido").length;
  return { total: s.length, vencidas, pct: s.length ? (s.length - vencidas) / s.length : null };
}

export type LinhaParadaVeiculo = { veiculo_id: string; placa: string; paradas: number; horasParado: number; abertas: number; disponibilidade: number | null };
/** Ranking de veículos pelo tempo parado no período (tempo cortado nos limites do período). */
export function paradasPorVeiculo(trajs: Trajetoria[], p: Periodo, agora: number): LinhaParadaVeiculo[] {
  const ate = Math.min(p.fim, agora);
  const horasPeriodo = Math.max(0, ate - p.inicio) / H;
  const m = new Map<string, LinhaParadaVeiculo>();
  for (const x of trajs) {
    if (x.situacao === "cancelada") continue;
    const h = x.segmentos.filter((g) => g.parado).reduce((a, g) => a + clip(g.inicio, g.fim ?? agora, { inicio: p.inicio, fim: ate }), 0);
    const ativa = x.situacao === "aberta";
    if (h <= 0 && !ativa) continue;
    const l = m.get(x.sol.veiculo_id) ?? { veiculo_id: x.sol.veiculo_id, placa: x.sol.placa, paradas: 0, horasParado: 0, abertas: 0, disponibilidade: null };
    if (h > 0) l.paradas++;
    l.horasParado += h;
    if (ativa) l.abertas++;
    m.set(x.sol.veiculo_id, l);
  }
  return [...m.values()].map((l) => ({ ...l, disponibilidade: horasPeriodo ? Math.max(0, 1 - l.horasParado / horasPeriodo) : null }))
    .sort((a, b) => b.horasParado - a.horasParado || a.placa.localeCompare(b.placa));
}

/** Horas por etapa de uma trajetória (soma se passou mais de uma vez). */
export function horasPorEtapa(x: Trajetoria): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of x.segmentos) m.set(s.etapa, (m.get(s.etapa) ?? 0) + s.horas);
  return m;
}

/** "45 min", "5 h", "2 d 4 h". */
export function fmtDuracao(h: number | null | undefined): string {
  if (h == null || !Number.isFinite(h)) return "—";
  if (h < 1) return `${Math.max(0, Math.round(h * 60))} min`;
  if (h < 24) return `${Math.round(h)} h`;
  const d = Math.floor(h / 24), r = Math.round(h - d * 24);
  return r === 24 ? `${d + 1} d` : r ? `${d} d ${r} h` : `${d} d`;
}
