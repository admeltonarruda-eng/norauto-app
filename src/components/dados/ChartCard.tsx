import { Maximize2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Container único de gráfico (contrato em `lib/graficos-contrato`: título = pergunta, unidade, legenda só com 2+ séries, fonte): título, subtítulo, legenda, área, rodapé com fonte e botão expandir. */
export function ChartCard({ titulo, subtitulo, unidade, periodo, legenda, fonte, acoes, altura = 280, expandir = true, className, children }: {
  titulo: ReactNode; subtitulo?: ReactNode; /** Unidade visível (R$, %, km…) — exigida pelo contrato de gráficos. */ unidade?: string; periodo?: string; legenda?: ReactNode; fonte?: ReactNode; acoes?: ReactNode;
  altura?: number; expandir?: boolean; className?: string; children: ReactNode;
}) {
  const cab = (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-foreground">{titulo}</h3>
      {(subtitulo || unidade || periodo) && <p className="text-xs text-muted-foreground">{[subtitulo, unidade && `Unidade: ${unidade}`, periodo].filter(Boolean).reduce<ReactNode[]>((a, x, i) => (i ? [...a, " · ", x] : [x]), [])}</p>}
    </div>
  );
  return (
    <Card className={cn("flex flex-col gap-3 p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        {cab}
        <div className="flex shrink-0 items-center gap-1">
          {acoes}
          {expandir && (
            <Dialog>
              <DialogTrigger asChild><Button size="icon" variant="ghost" aria-label="Expandir gráfico"><Maximize2 className="h-4 w-4" /></Button></DialogTrigger>
              <DialogContent className="max-w-6xl">
                <DialogHeader><DialogTitle>{titulo}</DialogTitle></DialogHeader>
                <div style={{ height: "70vh" }}>{children}</div>
                {fonte && <p className="text-2xs text-muted-foreground">Fonte: {fonte}</p>}
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>
      {legenda && <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{legenda}</div>}
      <div style={{ height: altura }}>{children}</div>
      {fonte && <p className="border-t pt-2 text-2xs text-muted-foreground">Fonte: {fonte}</p>}
    </Card>
  );
}
