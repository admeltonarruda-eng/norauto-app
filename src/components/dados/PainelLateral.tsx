import * as React from "react";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/hooks/use-auth";

/** Substitui `DialogContent` dentro do mesmo `<Dialog>`: mesmo conteúdo, aberto como painel lateral à direita.
 *  Larguras/alturas de janela (max-w-*, max-h-*) são descartadas; o painel rola sozinho. Só visual. */
export const PainelLateralContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SheetContent>>(
  ({ className, ...props }, ref) => {
    const cls = (className ?? "").split(/\s+/).filter((c) => !/^(sm:|md:|lg:)?max-[wh]-/.test(c) && c !== "overflow-y-auto").join(" ");
    return <SheetContent ref={ref} side="right" className={cn("w-full overflow-y-auto sm:max-w-2xl", cls)} {...props} />;
  },
);
PainelLateralContent.displayName = "PainelLateralContent";

/** Lê um nome legível do indicador a partir das props mais comuns dos cartões. */
function nomeDe(el: React.ReactNode, n: number): string {
  const p = React.isValidElement(el) ? (el.props as Record<string, unknown>) : {};
  for (const k of ["titulo", "label", "title", "nome", "rotulo"]) if (typeof p[k] === "string") return p[k] as string;
  return `Indicador ${n + 1}`;
}

/** Faixa de indicadores: 5 principais visíveis, demais em "Ver mais indicadores" (nenhum é removido).
 *  Com `id`, cada usuário escolhe quais são os principais; a escolha fica salva neste navegador por usuário. */
export function FaixaKpis({ children, max = 5, className, id }: { children: React.ReactNode; max?: number; className?: string; id?: string }) {
  const itens = React.Children.toArray(children).filter(Boolean);
  const nomes = itens.map(nomeDe);
  const { user } = useAuth();
  const chave = id && user ? `kpis:${user.id}:${id}` : null;
  const [aberto, setAberto] = React.useState(false);
  const [escolhidos, setEscolhidos] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    if (!chave) return;
    try { const v = JSON.parse(localStorage.getItem(chave) ?? "null"); if (Array.isArray(v)) setEscolhidos(v); } catch { /* ignora */ }
  }, [chave]);
  const salvar = (v: string[] | null) => { setEscolhidos(v); if (chave) v ? localStorage.setItem(chave, JSON.stringify(v)) : localStorage.removeItem(chave); };
  const validos = (escolhidos ?? []).filter((n) => nomes.includes(n)).slice(0, max);
  const principaisIdx = validos.length ? validos.map((n) => nomes.indexOf(n)) : itens.slice(0, max).map((_, i) => i);
  const principais = principaisIdx.map((i) => itens[i]);
  const extras = itens.filter((_, i) => !principaisIdx.includes(i));
  const grid = cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5", className);
  const marcados = principaisIdx.map((i) => nomes[i] as string);
  const alternar = (n: string) => {
    if (marcados.includes(n)) salvar(marcados.filter((x) => x !== n));
    else if (marcados.length < max) salvar([...marcados, n]);
  };
  return (
    <section aria-label="Indicadores" className="space-y-2">
      <div className={grid}>{principais}</div>
      {aberto && extras.length > 0 && <div id="kpis-extras" className={grid}>{extras}</div>}
      <div className="flex flex-wrap items-center gap-3">
        {extras.length > 0 && (
          <button type="button" aria-expanded={aberto} aria-controls="kpis-extras" onClick={() => setAberto((v) => !v)}
            className="text-xs font-medium text-primary hover:underline">
            {aberto ? "Ver menos indicadores" : `Ver mais indicadores (${extras.length})`}
          </button>
        )}
        {chave && itens.length > max && (
          <Popover>
            <PopoverTrigger className="text-xs text-muted-foreground hover:text-foreground hover:underline">Escolher principais</PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-2">
              <p className="text-xs text-muted-foreground">Marque até {max} indicadores para ficarem sempre visíveis ({marcados.length}/{max}).</p>
              <ul className="max-h-64 space-y-1 overflow-y-auto">
                {nomes.map((n) => {
                  const on = marcados.includes(n);
                  return (
                    <li key={n}>
                      <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={on} disabled={!on && marcados.length >= max} onCheckedChange={() => alternar(n)} />{n}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <button type="button" onClick={() => salvar(null)} className="text-xs text-primary hover:underline">Voltar ao padrão</button>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </section>
  );
}
