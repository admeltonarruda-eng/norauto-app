import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Padrão de página interna: título único, descrição curta, ações à direita e conteúdo com respiro. Só visual.
 *  `topo` fica acima do título (abas, "voltar"); `extra` fica logo abaixo da descrição (selos). */
export function PaginaInterna({ titulo, descricao, icone: Icone, acoes, topo, extra, embutida, children }: {
  titulo: ReactNode; descricao?: ReactNode; icone?: LucideIcon; acoes?: ReactNode; topo?: ReactNode; extra?: ReactNode;
  /** Já está dentro de um layout com margem: não repete a margem externa. */
  embutida?: boolean; children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-screen-2xl space-y-6", !embutida && "p-4 sm:p-6")}>
      {topo}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icone && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary"><Icone className="h-5 w-5" /></span>}
          <div className="min-w-0">
            <h1 className="text-foreground">{titulo}</h1>
            {descricao && <div className="mt-1 max-w-3xl text-sm text-muted-foreground">{descricao}</div>}
            {extra && <div className="mt-2">{extra}</div>}
          </div>
        </div>
        {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{acoes}</div>}
      </header>
      {children}
    </div>
  );
}
