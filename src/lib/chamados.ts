// Regras (browser-safe) da Central de chamados: prioridade Impacto × Urgência, prazo em horas úteis,
// transições de status (espelham a função do banco chamado_mudar_status), situação do SLA e indicadores.

export type Impacto = "alto" | "medio" | "baixo";
export type Urgencia = "alta" | "media" | "baixa";
export type Prioridade = "P1" | "P2" | "P3" | "P4";
export type StatusChamado = "aberto" | "em_triagem" | "aguardando_aprovacao" | "em_atendimento" | "aguardando_solicitante" | "aguardando_terceiro" | "resolvido" | "encerrado" | "reaberto" | "cancelado";

export const IMPACTO_LABEL: Record<Impacto, string> = { alto: "Alto — para a operação ou vários usuários", medio: "Médio — afeta um setor ou processo", baixo: "Baixo — afeta só uma pessoa" };
export const URGENCIA_LABEL: Record<Urgencia, string> = { alta: "Alta — precisa agora", media: "Média — pode esperar algumas horas", baixa: "Baixa — sem pressa" };
export const PRIORIDADE_LABEL: Record<Prioridade, string> = { P1: "P1 · Crítica", P2: "P2 · Alta", P3: "P3 · Média", P4: "P4 · Baixa" };
export const STATUS_LABEL: Record<StatusChamado, string> = {
  aberto: "Aberto", em_triagem: "Em triagem", aguardando_aprovacao: "Aguardando aprovação", em_atendimento: "Em atendimento",
  aguardando_solicitante: "Aguardando solicitante", aguardando_terceiro: "Aguardando terceiro", resolvido: "Resolvido",
  encerrado: "Encerrado", reaberto: "Reaberto", cancelado: "Cancelado",
};
export const STATUS_FINAIS: StatusChamado[] = ["encerrado", "cancelado"];
export const STATUS_PAUSA: StatusChamado[] = ["aguardando_solicitante", "aguardando_terceiro"];

/** Matriz Impacto × Urgência. */
const MATRIZ: Record<Impacto, Record<Urgencia, Prioridade>> = {
  alto: { alta: "P1", media: "P2", baixa: "P3" },
  medio: { alta: "P2", media: "P3", baixa: "P4" },
  baixo: { alta: "P3", media: "P4", baixa: "P4" },
};
export const prioridade = (i: Impacto, u: Urgencia): Prioridade => MATRIZ[i][u];

/** Calendário útil: segunda a sexta, 08:00–18:00 (horário de Brasília, UTC-3). */
export const EXPEDIENTE = { inicio: 8, fim: 18 } as const;
const FUSO_MS = 3 * 3_600_000;
/** Soma horas úteis a partir de um instante; fora do expediente começa a contar no próximo horário útil. */
export function somarHorasUteis(de: Date, horas: number): Date {
  let t = de.getTime() - FUSO_MS; // relógio local como UTC
  let restante = Math.round(horas * 60) * 60_000;
  for (let guarda = 0; guarda < 10_000; guarda++) {
    const d = new Date(t);
    const dow = d.getUTCDay();
    const ini = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), EXPEDIENTE.inicio);
    const fim = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), EXPEDIENTE.fim);
    if (dow === 0 || dow === 6 || t >= fim) { t = ini + 86_400_000; continue; }
    if (t < ini) t = ini;
    const cabe = fim - t;
    if (restante <= cabe) return new Date(t + restante + FUSO_MS);
    restante -= cabe;
    t = ini + 86_400_000;
  }
  throw new Error("prazo fora do limite");
}

export type SlaPrazo = { prioridade: Prioridade; tpr_horas: number; tmr_horas: number };
export function prazosDoChamado(abertura: Date, p: Prioridade, sla: SlaPrazo[]) {
  const s = sla.find((x) => x.prioridade === p);
  if (!s) return null; // setor sem SLA = configuração pendente
  return { prazo_resposta: somarHorasUteis(abertura, s.tpr_horas), prazo_solucao: somarHorasUteis(abertura, s.tmr_horas) };
}

/** Transições permitidas (iguais à função do banco). */
const ATENDENTE: Partial<Record<StatusChamado, StatusChamado[]>> = {
  aberto: ["em_triagem", "em_atendimento", "aguardando_aprovacao", "cancelado"],
  reaberto: ["em_triagem", "em_atendimento", "cancelado"],
  em_triagem: ["em_atendimento", "aguardando_aprovacao", "cancelado"],
  aguardando_aprovacao: ["em_atendimento", "cancelado"],
  em_atendimento: ["aguardando_solicitante", "aguardando_terceiro", "resolvido", "cancelado"],
  aguardando_solicitante: ["em_atendimento", "resolvido", "cancelado"],
  aguardando_terceiro: ["em_atendimento", "resolvido", "cancelado"],
};
export const PRECISA_MOTIVO: StatusChamado[] = ["cancelado", "reaberto", "aguardando_terceiro"];
export const DIAS_REABERTURA = 15;
export function proximosStatus(c: { status: StatusChamado; reaberturas: number; resolvido_em: string | null; encerrado_em: string | null }, papel: { atende: boolean; dono: boolean }, agora = new Date()): StatusChamado[] {
  const out = new Set<StatusChamado>(papel.atende ? ATENDENTE[c.status] ?? [] : []);
  if (papel.dono) {
    if (["aberto", "em_triagem"].includes(c.status)) out.add("cancelado");
    if (c.status === "aguardando_solicitante") out.add("em_atendimento");
    if (c.status === "resolvido") out.add("encerrado");
    const base = c.resolvido_em ?? c.encerrado_em;
    const noPrazo = base ? agora.getTime() - new Date(base).getTime() <= DIAS_REABERTURA * 86_400_000 : false;
    if ((c.status === "resolvido" || c.status === "encerrado") && c.reaberturas < 1 && noPrazo) out.add("reaberto");
  }
  return [...out];
}

export type SituacaoSla = "no_prazo" | "alerta_75" | "alerta_90" | "estourado" | "cumprido" | "violado" | "pausado";
export const SITUACAO_SLA_LABEL: Record<SituacaoSla, string> = {
  no_prazo: "No prazo", alerta_75: "75% do prazo", alerta_90: "90% do prazo", estourado: "Prazo estourado",
  cumprido: "Cumprido", violado: "Fora do prazo", pausado: "Pausado",
};
/** Situação de um prazo: concluído (cumprido/violado) ou em curso pela fração consumida (alertas em 75% e 90%). */
export function situacaoPrazo(inicio: string, prazo: string, concluido: string | null, agora = new Date(), pausado = false): SituacaoSla {
  if (concluido) return new Date(concluido) <= new Date(prazo) ? "cumprido" : "violado";
  if (pausado) return "pausado";
  const total = new Date(prazo).getTime() - new Date(inicio).getTime();
  const usado = agora.getTime() - new Date(inicio).getTime();
  const f = total > 0 ? usado / total : 1;
  return f >= 1 ? "estourado" : f >= 0.9 ? "alerta_90" : f >= 0.75 ? "alerta_75" : "no_prazo";
}
/** Escalonamento: nível 1 atendente (75%), 2 supervisor do setor (90%), 3 gestor/admin (estourado). */
export function nivelEscalonamento(s: SituacaoSla): 0 | 1 | 2 | 3 {
  return s === "alerta_75" ? 1 : s === "alerta_90" ? 2 : s === "estourado" ? 3 : 0;
}

export type ChamadoKpi = {
  setor_id: string; status: StatusChamado; created_at: string; prazo_resposta: string; prazo_solucao: string;
  respondido_em: string | null; resolvido_em: string | null; reaberturas: number;
};
const media = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
/** Indicadores: backlog, SLA de resposta e de solução cumpridos, tempos médios (horas corridas) e taxa de reabertura. */
export function indicadoresChamados(cs: ChamadoKpi[], agora = new Date()) {
  const abertos = cs.filter((c) => !STATUS_FINAIS.includes(c.status) && c.status !== "resolvido");
  const resp = cs.filter((c) => c.respondido_em);
  const resol = cs.filter((c) => c.resolvido_em);
  const h = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
  return {
    total: cs.length,
    backlog: abertos.length,
    atrasados: abertos.filter((c) => new Date(c.prazo_solucao) < agora).length,
    slaRespostaPct: pct(resp.filter((c) => new Date(c.respondido_em!) <= new Date(c.prazo_resposta)).length, resp.length),
    slaSolucaoPct: pct(resol.filter((c) => new Date(c.resolvido_em!) <= new Date(c.prazo_solucao)).length, resol.length),
    tprHoras: media(resp.map((c) => h(c.created_at, c.respondido_em!))),
    tmrHoras: media(resol.map((c) => h(c.created_at, c.resolvido_em!))),
    reaberturaPct: pct(cs.filter((c) => c.reaberturas > 0).length, resol.length),
  };
}
