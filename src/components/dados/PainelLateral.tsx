import * as React from "react";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** Substitui `DialogContent` dentro do mesmo `<Dialog>`: mesmo conteúdo, aberto como painel lateral à direita.
 *  Larguras/alturas de janela (max-w-*, max-h-*) são descartadas; o painel rola sozinho. Só visual. */
export const PainelLateralContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SheetContent>>(
  ({ className, ...props }, ref) => {
    const cls = (className ?? "").split(/\s+/).filter((c) => !/^(sm:|md:|lg:)?max-[wh]-/.test(c) && c !== "overflow-y-auto").join(" ");
    return <SheetContent ref={ref} side="right" className={cn("w-full overflow-y-auto sm:max-w-2xl", cls)} {...props} />;
  },
);
PainelLateralContent.displayName = "PainelLateralContent";

/** Faixa de indicadores: mostra os 5 primeiros; os demais ficam em "Ver mais indicadores" (nenhum é removido). */
export function FaixaKpis({ children, max = 5, className }: { children: React.ReactNode; max?: number; className?: string }) {
  const itens = React.Children.toArray(children).filter(Boolean);
  const [aberto, setAberto] = React.useState(false);
  const grid = cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5", className);
  return (
    <section aria-label="Indicadores" className="space-y-2">
      <div className={grid}>{itens.slice(0, max)}</div>
      {itens.length > max && (
        <>
          {aberto && <div id="kpis-extras" className={grid}>{itens.slice(max)}</div>}
          <button type="button" aria-expanded={aberto} aria-controls="kpis-extras" onClick={() => setAberto((v) => !v)}
            className="text-xs font-medium text-primary hover:underline">
            {aberto ? "Ver menos indicadores" : `Ver mais indicadores (${itens.length - max})`}
          </button>
        </>
      )}
    </section>
  );
}
