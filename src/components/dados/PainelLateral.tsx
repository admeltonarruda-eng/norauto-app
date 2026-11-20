import * as React from "react";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

type MapaKpis = Record<string, string[]>;
let cacheConta: { uid: string; p: Promise<MapaKpis> } | null = null;
function lerConta(uid: string): Promise<MapaKpis> {
  if (cacheConta?.uid !== uid) {
    cacheConta = { uid, p: Promise.resolve(supabase.from("profiles").select("kpis_principais").eq("id", uid).maybeSingle())
      .then(({ data }) => ((data?.kpis_principais ?? {}) as MapaKpis)).catch(() => ({})) };
  }
  return cacheConta.p;
}
/** Grava a escolha de um painel na conta, preservando as dos outros painéis. */
async function gravarConta(uid: string, painel: string, v: string[] | null) {
  const atual = { ...(await lerConta(uid)) };
  if (v) atual[painel] = v; else delete atual[painel];
  cacheConta = { uid, p: Promise.resolve(atual) };
  await supabase.from("profiles").update({ kpis_principais: atual }).eq("id", uid);
}

/** Substitui `DialogContent` dentro do mesmo `<Dialog>`: mesmo conteúdo, aberto como painel lateral à direita.
 *  Larguras/alturas de janela (max-w-*, max-h-*) são descartadas; o painel rola sozinho. Só visual. */
export const PainelLateralContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SheetContent>>(
  ({ className, ...props }, ref) => {
    const cls = (className ?? "").split(/\s+/).filter((c) => !/^(sm:|md:|lg:)?max-[wh]-/.test(c) && c !== "overflow-y-auto").join(" ");
    return <SheetContent ref={ref} side="right" className={cn("flex h-dvh w-full max-w-full flex-col gap-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-2xl sm:p-6 [&>button:first-of-type]:z-10 [&>button:first-of-type]:right-2 [&>button:first-of-type]:top-2 [&>div:nth-child(2)]:pr-10 [&>button:first-of-type]:h-11 [&>button:first-of-type]:w-11 [&>button:first-of-type]:grid [&>button:first-of-type]:place-items-center [&_table]:min-w-max [&_.overflow-x-auto]:max-w-full", cls)} {...props} />;
  },
);
PainelLateralContent.displayName = "PainelLateralContent";

/** Primeiro texto encontrado na árvore do elemento (ex.: o rótulo do cartão). */
function textoDe(n: React.ReactNode, prof = 0): string {
  if (prof > 8 || n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n).trim();
  if (Array.isArray(n)) { for (const c of n) { const t = textoDe(c, prof + 1); if (t) return t; } return ""; }
  if (React.isValidElement(n)) {
    const p = n.props as Record<string, unknown>;
    for (const k of ["titulo", "label", "title", "nome", "rotulo", "aria-label"]) { const t = textoDe(p[k] as React.ReactNode, prof + 1); if (t) return t; }
    return textoDe(p["children"] as React.ReactNode, prof + 1);
  }
  return "";
}

/** Nome legível do indicador: props de título ou o primeiro texto do cartão. */
function nomeDe(el: React.ReactNode, n: number): string {
  return textoDe(el).slice(0, 60) || `Indicador ${n + 1}`;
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
    let vivo = true;
    void lerConta(user!.id).then((m) => {
      if (!vivo || !id) return;
      const v = m[id];
      if (Array.isArray(v)) { setEscolhidos(v); localStorage.setItem(chave, JSON.stringify(v)); }
      else { // escolha antiga só deste navegador: leva para a conta
        try { const loc = JSON.parse(localStorage.getItem(chave) ?? "null"); if (Array.isArray(loc)) void gravarConta(user!.id, id, loc); } catch { /* ignora */ }
      }
    });
    return () => { vivo = false; };
  }, [chave]);
  const salvar = (v: string[] | null) => {
    setEscolhidos(v);
    if (!chave || !id || !user) return;
    if (v) localStorage.setItem(chave, JSON.stringify(v)); else localStorage.removeItem(chave);
    void gravarConta(user.id, id, v);
  };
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
