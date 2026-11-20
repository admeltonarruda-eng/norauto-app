import { StatusPill, type TomStatus } from "@/components/dados";
import { PRIORIDADE_LABEL, SITUACAO_SLA_LABEL, STATUS_LABEL, situacaoPrazo, STATUS_PAUSA, type Prioridade, type SituacaoSla, type StatusChamado } from "@/lib/chamados";
import type { Chamado } from "./dados";

const TOM_PRIORIDADE: Record<Prioridade, TomStatus> = { P1: "perigo", P2: "atencao", P3: "info", P4: "neutro" };
const MAPA_PRIORIDADE = Object.fromEntries(Object.entries(PRIORIDADE_LABEL).map(([k, v]) => [k, { rotulo: v, tom: TOM_PRIORIDADE[k as Prioridade] }])) as Record<Prioridade, { rotulo: string; tom: TomStatus }>;
const TOM_STATUS: Record<StatusChamado, TomStatus> = {
  aberto: "info", em_triagem: "andamento", aguardando_aprovacao: "pausa", em_atendimento: "andamento", aguardando_solicitante: "pausa",
  aguardando_terceiro: "pausa", resolvido: "sucesso", encerrado: "neutro", reaberto: "atencao", cancelado: "neutro",
};
const MAPA_STATUS = Object.fromEntries(Object.entries(STATUS_LABEL).map(([k, v]) => [k, { rotulo: v, tom: TOM_STATUS[k as StatusChamado] }])) as Record<StatusChamado, { rotulo: string; tom: TomStatus }>;
const TOM_SLA: Record<SituacaoSla, TomStatus> = { no_prazo: "neutro", alerta_75: "atencao", alerta_90: "atencao", estourado: "perigo", cumprido: "sucesso", violado: "perigo", pausado: "pausa" };
const MAPA_SLA = Object.fromEntries(Object.entries(SITUACAO_SLA_LABEL).map(([k, v]) => [k, { rotulo: v, tom: TOM_SLA[k as SituacaoSla] }])) as Record<SituacaoSla, { rotulo: string; tom: TomStatus }>;

export function SeloPrioridade({ p }: { p: Prioridade }) {
  return <StatusPill status={p} mapa={MAPA_PRIORIDADE} />;
}
export function SeloStatus({ s }: { s: StatusChamado }) {
  return <StatusPill status={s} mapa={MAPA_STATUS} />;
}
export function SeloSla({ c, tipo }: { c: Chamado; tipo: "resposta" | "solucao" }) {
  const s = tipo === "resposta"
    ? situacaoPrazo(c.created_at, c.prazo_resposta, c.respondido_em)
    : situacaoPrazo(c.created_at, c.prazo_solucao, c.resolvido_em ?? (c.status === "cancelado" ? c.encerrado_em : null), new Date(), STATUS_PAUSA.includes(c.status));
  return <StatusPill status={s} mapa={MAPA_SLA} />;
}
export const fmtDataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
