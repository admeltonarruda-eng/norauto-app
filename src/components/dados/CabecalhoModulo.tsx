import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Cabeçalho oficial (mesmo visual do `PaginaInterna`) para layouts que já têm seu próprio contêiner.
 *  O caminho (breadcrumb) é sempre o da barra superior, gerado do menu. Só visual. */
export function CabecalhoModulo({ titulo, descricao, icone: Icone, acoes, extra }: {
  titulo: ReactNode; descricao?: ReactNode; icone?: LucideIcon; acoes?: ReactNode; extra?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {Icone && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary"><Icone className="h-5 w-5" aria-hidden /></span>}
        <div className="min-w-0">
          <h1 className="text-foreground">{titulo}</h1>
          {descricao && <div className="mt-1 max-w-3xl text-sm text-muted-foreground">{descricao}</div>}
          {extra && <div className="mt-2">{extra}</div>}
        </div>
      </div>
      {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{acoes}</div>}
    </header>
  );
}
