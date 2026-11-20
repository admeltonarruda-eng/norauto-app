import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Padrão de página interna: título único, descrição curta, ações à direita e conteúdo com respiro. Só visual. */
export function PaginaInterna({ titulo, descricao, icone: Icone, acoes, children }: {
  titulo: string; descricao?: ReactNode; icone?: LucideIcon; acoes?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {Icone && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary"><Icone className="h-5 w-5" /></span>}
          <div className="min-w-0">
            <h1 className="truncate text-foreground">{titulo}</h1>
            {descricao && <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>}
          </div>
        </div>
        {acoes && <div className="flex shrink-0 flex-wrap justify-end gap-2">{acoes}</div>}
      </header>
      {children}
    </div>
  );
}
