import { Badge } from "@/components/ui/badge";
import { PRIORIDADE_LABEL, SITUACAO_SLA_LABEL, STATUS_LABEL, situacaoPrazo, STATUS_PAUSA, type Prioridade, type StatusChamado } from "@/lib/chamados";
import type { Chamado } from "./dados";

export function SeloPrioridade({ p }: { p: Prioridade }) {
  return <Badge variant={p === "P1" ? "destructive" : p === "P2" ? "default" : "secondary"}>{PRIORIDADE_LABEL[p]}</Badge>;
}
export function SeloStatus({ s }: { s: StatusChamado }) {
  return <Badge variant="outline">{STATUS_LABEL[s]}</Badge>;
}
export function SeloSla({ c, tipo }: { c: Chamado; tipo: "resposta" | "solucao" }) {
  const s = tipo === "resposta"
    ? situacaoPrazo(c.created_at, c.prazo_resposta, c.respondido_em)
    : situacaoPrazo(c.created_at, c.prazo_solucao, c.resolvido_em ?? (c.status === "cancelado" ? c.encerrado_em : null), new Date(), STATUS_PAUSA.includes(c.status));
  const cls = s === "estourado" || s === "violado" ? "border-destructive text-destructive" : s === "alerta_90" || s === "alerta_75" ? "border-warning text-warning-foreground" : s === "cumprido" ? "border-success text-success" : "";
  return <Badge variant="outline" className={cls}>{SITUACAO_SLA_LABEL[s]}</Badge>;
}
export const fmtDataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
