import * as React from "react";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const restrictToVerticalAxis = ({ transform }: { transform: { x: number; y: number; scaleX: number; scaleY: number } }) => ({ ...transform, x: 0 });

/** Linha arrastável: a alça (⋮⋮) arrasta com mouse, toque ou teclado (espaço + setas). */
function ItemOrdenavel({ id, children }: { id: string; children: (alca: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const alca = (
    <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar ${id}`}
      className="grid h-9 w-8 shrink-0 cursor-grab touch-none place-items-center rounded text-muted-foreground hover:bg-muted active:cursor-grabbing">
      <GripVertical className="h-4 w-4" />
    </button>
  );
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-center gap-1 rounded bg-popover", isDragging && "relative z-10 shadow-md ring-1 ring-border")}>
      {children(alca)}
    </li>
  );
}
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

const PROPS_ROTULO = ["titulo", "label", "title", "nome", "rotulo", "aria-label"] as const;
/** Valores (R$, %, números, datas, "—") não são rótulos. */
const pareceValor = (t: string) => /^[\s—–\-+R$%.,:/0-9()kKmMxX]*$/.test(t) || /^R\$\s?[\d.,]/.test(t);

type Cand = { t: string; peso: number; ordem: number };
/** Percorre o cartão coletando textos; ignora ícones (svg), leitores de tela, legendas e valores. */
function coletar(n: React.ReactNode, out: Cand[], peso = 0, prof = 0) {
  if (prof > 10 || n == null || typeof n === "boolean") return;
  if (typeof n === "string" || typeof n === "number") {
    const t = String(n).replace(/\s+/g, " ").trim();
    if (t.length >= 2 && !pareceValor(t)) out.push({ t, peso, ordem: out.length });
    return;
  }
  if (Array.isArray(n)) { n.forEach((c) => coletar(c, out, peso, prof + 1)); return; }
  if (!React.isValidElement(n)) return;
  const p = n.props as Record<string, unknown>;
  if (typeof n.type === "string" && ["svg", "img", "small", "sup", "sub"].includes(n.type)) return;
  if (typeof n.type !== "string" && /icon|lucide/i.test(String((n.type as { displayName?: string }).displayName ?? ""))) return;
  if (p["aria-hidden"] === true || p["aria-hidden"] === "true") return;
  const cls = typeof p["className"] === "string" ? (p["className"] as string) : "";
  if (/\bsr-only\b/.test(cls)) return;
  let w = peso;
  if (/muted-foreground|uppercase|tracking-/.test(cls)) w += 2; // estilo típico de rótulo
  if (/text-(\[10px\]|2xs)|italic/.test(cls)) w -= 3;              // legenda / nota de rodapé
  if (/font-(bold|semibold)|text-(lg|xl|2xl|3xl)/.test(cls)) w -= 1; // valor em destaque
  for (const k of PROPS_ROTULO) {
    const v = p[k];
    if (v != null && typeof v !== "function") coletar(v as React.ReactNode, out, w + 10, prof + 1);
  }
  coletar(p["children"] as React.ReactNode, out, w, prof + 1);
}

/** Rótulo real do indicador: prop de título do cartão, senão o texto com estilo de rótulo. */
export function nomeDe(el: React.ReactNode, n: number): string {
  const c: Cand[] = [];
  coletar(el, c);
  c.sort((x, y) => y.peso - x.peso || x.ordem - y.ordem);
  return c[0]?.t.slice(0, 60) || `Indicador ${n + 1}`;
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
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const mover = (i: number, d: number) => {
    const v = [...marcados]; const j = i + d;
    if (j < 0 || j >= v.length) return;
    [v[i], v[j]] = [v[j] as string, v[i] as string];
    salvar(v);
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
              <p className="text-xs text-muted-foreground">Marque até {max} indicadores e use as setas para definir a ordem ({marcados.length}/{max}).</p>
              <DndContext sensors={sensores} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]}
                onDragEnd={({ active, over }) => {
                  if (!over || active.id === over.id) return;
                  salvar(arrayMove(marcados, marcados.indexOf(String(active.id)), marcados.indexOf(String(over.id))));
                }}>
                <ul className="max-h-72 space-y-1 overflow-y-auto" aria-label="Indicadores">
                  <SortableContext items={marcados} strategy={verticalListSortingStrategy}>
                    {marcados.map((n, pos) => (
                      <ItemOrdenavel key={n} id={n}>
                        {(alca) => (
                          <>
                            {alca}
                            <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                              <Checkbox checked onCheckedChange={() => alternar(n)} />
                              <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{pos + 1}º</span>
                              <span className="truncate">{n}</span>
                            </label>
                            <button type="button" aria-label={`Subir ${n}`} disabled={pos === 0} onClick={() => mover(pos, -1)}
                              className="grid h-9 w-9 shrink-0 place-items-center rounded hover:bg-muted disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                            <button type="button" aria-label={`Descer ${n}`} disabled={pos === marcados.length - 1} onClick={() => mover(pos, 1)}
                              className="grid h-9 w-9 shrink-0 place-items-center rounded hover:bg-muted disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                          </>
                        )}
                      </ItemOrdenavel>
                    ))}
                  </SortableContext>
                  {nomes.filter((n) => !marcados.includes(n)).map((n) => (
                    <li key={n} className="flex items-center gap-1 pl-9">
                      <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={false} disabled={marcados.length >= max} onCheckedChange={() => alternar(n)} />
                        <span className="truncate">{n}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </DndContext>
              <button type="button" onClick={() => salvar(null)} className="text-xs text-primary hover:underline">Voltar ao padrão</button>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </section>
  );
}
