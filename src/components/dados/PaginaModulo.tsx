import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { PageHeader } from "./PageHeader";
import { GrupoAcoes, type AcaoModulo } from "./Acoes";

type Cabecalho = Omit<Parameters<typeof PageHeader>[0], "children">;

/** Template oficial de página de módulo, ordem fixa:
 *  1 cabeçalho · 2 filtros · 3 faixa de KPIs (máx. 5) · 4 gráfico + tabela (lado a lado em telas largas)
 *  · 5 ações da tabela ficam dentro da própria tabela · 6 detalhe em painel lateral (`PainelDetalhe`).
 *  Camadas ausentes são omitidas — nunca preencher com dados inventados. `complemento` guarda blocos
 *  existentes que não se encaixam (mantidos, abaixo da área principal). */
export function PaginaModulo({ cabecalho, acoes, filtros, kpis, grafico, tabela, complemento, children }: {
  cabecalho: Cabecalho;
  /** Ações do cabeçalho filtradas pelo perfil (somadas às de `cabecalho`). */
  acoes?: AcaoModulo[]; filtros?: ReactNode; kpis?: ReactNode; grafico?: ReactNode; tabela?: ReactNode;
  complemento?: ReactNode; children?: ReactNode;
}) {
  return (
    <PageHeader {...cabecalho} acoesSecundarias={acoes?.length ? <>{cabecalho.acoesSecundarias}<GrupoAcoes acoes={acoes} /></> : cabecalho.acoesSecundarias}>
      {filtros && <section aria-label="Filtros">{filtros}</section>}
      {kpis && <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{kpis}</section>}
      {(grafico || tabela) && (
        <section className={cn("grid gap-4", grafico && tabela && "xl:grid-cols-2")}>
          {grafico && <div className="min-w-0">{grafico}</div>}
          {tabela && <div className="min-w-0">{tabela}</div>}
        </section>
      )}
      {complemento}
      {children}
    </PageHeader>
  );
}

/** Detalhe de um registro: sempre painel lateral, nunca modal. */
export function PainelDetalhe({ aberto, onFechar, titulo, descricao, children }: {
  aberto: boolean; onFechar: () => void; titulo: ReactNode; descricao?: ReactNode; children: ReactNode;
}) {
  return (
    <Sheet open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle>{titulo}</SheetTitle>{descricao && <SheetDescription>{descricao}</SheetDescription>}</SheetHeader>
        <div className="mt-4 space-y-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
