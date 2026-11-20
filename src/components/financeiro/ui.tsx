import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";

export function Kpi({ titulo, valor, sub, tom, alerta, link }: { titulo: string; valor: ReactNode; sub?: ReactNode; tom?: "bom" | "ruim" | "atencao"; alerta?: string; link?: ReactNode }) {
  const cls = tom === "ruim" ? "text-destructive" : tom === "bom" ? "text-success" : tom === "atencao" ? "text-warning-foreground" : "text-foreground";
  return (
    <Card className="p-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={`mt-1 break-words text-base font-bold sm:text-xl tabular-nums leading-tight ${cls}`}>{valor}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
      {tom === "ruim" && alerta && <p role="note" className="mt-1.5 border-t pt-1.5 text-xs text-destructive">Por que está vermelho: {alerta}</p>}
      {tom === "ruim" && link && <div className="mt-1 text-xs font-medium text-primary underline-offset-2 hover:underline">{link}</div>}
    </Card>
  );
}

export function Estado({ carregando, erro, vazio, children }: { carregando: boolean; erro: unknown; vazio: boolean; children: ReactNode }) {
  if (erro) return <QueryErrorCard error={erro} />;
  if (carregando) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>;
  if (vazio) return <Card className="p-6 text-sm text-muted-foreground">Ainda não há lançamentos. Use "Ler planilhas agora" para trazer o fluxo de caixa do SharePoint.</Card>;
  return <>{children}</>;
}

export const valorCls = (n: number) => (n < 0 ? "text-destructive" : "");
