import type { LucideIcon } from "lucide-react";
import { AlertTriangle, CheckCircle2, Circle, Clock, Info, PauseCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { traduzirStatus } from "@/lib/status-taxonomia";

/** Lista fechada de tons: cada tom tem sempre a mesma cor e o mesmo ícone. */
export type TomStatus = "sucesso" | "atencao" | "perigo" | "info" | "neutro" | "pausa" | "andamento";
const TOM: Record<TomStatus, { cls: string; icone: LucideIcon }> = {
  sucesso: { cls: "border-success/40 bg-success/10 text-success", icone: CheckCircle2 },
  atencao: { cls: "border-attention/40 bg-attention/10 text-attention", icone: AlertTriangle },
  perigo: { cls: "border-destructive/40 bg-destructive/10 text-destructive", icone: XCircle },
  info: { cls: "border-info/40 bg-info/10 text-info", icone: Info },
  andamento: { cls: "border-primary/40 bg-primary/10 text-primary", icone: Clock },
  pausa: { cls: "border-border bg-muted text-muted-foreground", icone: PauseCircle },
  neutro: { cls: "border-border bg-background text-foreground", icone: Circle },
};

/** Pílula de status. `mapa` liga cada status da lista fechada a rótulo + tom; status fora do mapa aparece neutro. */
export function StatusPill<S extends string>({ status, mapa, className, semIcone }: {
  status: S; mapa: Record<S, { rotulo: string; tom: TomStatus }>; className?: string; semIcone?: boolean;
}) {
  const d = mapa[status] ?? { rotulo: String(status), tom: "neutro" as TomStatus };
  const t = TOM[d.tom]; const Icone = t.icone;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", t.cls, className)}>
      {!semIcone && <Icone className="h-3 w-3 shrink-0" aria-hidden />}{d.rotulo}
    </span>
  );
}

/** Selo oficial: traduz o valor técnico pela taxonomia única (mesmo estado = mesmo rótulo, cor e ícone). */
export function Status({ dominio, valor, rotulo, className, semIcone }: {
  dominio: string; valor: string | null | undefined; rotulo?: string; className?: string; semIcone?: boolean;
}) {
  const e = traduzirStatus(dominio, valor);
  const chave = valor ?? "";
  return <span title={e.descricao} className="inline-flex"><StatusPill status={chave} mapa={{ [chave]: { rotulo: rotulo ?? e.rotulo, tom: e.tom } }} className={className} semIcone={semIcone} /></span>;
}
