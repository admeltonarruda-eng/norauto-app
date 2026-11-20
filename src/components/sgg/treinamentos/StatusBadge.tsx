import { Badge } from "@/components/ui/badge";
import { Status } from "@/components/dados/StatusPill";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type StatusTreino } from "@/lib/treinamentos";

const CLS: Record<StatusTreino, string> = {
  em_dia: "bg-success text-success-foreground",
  a_vencer: "bg-warning text-warning-foreground",
  vencido: "bg-destructive text-destructive-foreground",
  nao_realizado: "bg-destructive/15 text-destructive border border-destructive/30",
  dispensado: "bg-muted text-muted-foreground border border-border",
};

export function StatusTreinoBadge({ s, exigido = true }: { s: StatusTreino; exigido?: boolean }) {
  if (!exigido) return <Status dominio="treinamento" valor="sem_validade" rotulo={`Não exigido · ${STATUS_LABEL[s]}`} />;
  return <Status dominio="treinamento" valor={s} rotulo={STATUS_LABEL[s]} />;
}

export function diasTexto(dias: number | null) {
  if (dias == null) return "";
  if (dias < 0) return `vencido há ${-dias} dia${dias === -1 ? "" : "s"}`;
  if (dias === 0) return "vence hoje";
  return `faltam ${dias} dia${dias === 1 ? "" : "s"}`;
}
