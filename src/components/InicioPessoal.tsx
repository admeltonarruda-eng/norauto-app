import { Link } from "@tanstack/react-router";
import { ClipboardList, ChevronRight, Star, History } from "lucide-react";
import { Card } from "@/components/ui/card";
import { NAV, type NavItem } from "@/components/navegacao";
import { useFavoritos, useRecentes } from "@/lib/atalhos/atalhos";

const porEndereco = new Map<string, NavItem>(NAV.flatMap((g) => g.items.map((i) => [i.to, i] as const)));

function Atalhos({ titulo, icone: Icone, lista }: { titulo: string; icone: typeof Star; lista: string[] }) {
  const itens = lista.map((to) => porEndereco.get(to)).filter((i): i is NavItem => !!i);
  if (!itens.length) return null;
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Icone className="h-3.5 w-3.5" />{titulo}</div>
      <div className="flex flex-wrap gap-2">
        {itens.map((i) => { const I = i.icon; return (
          <Link key={i.to} to={i.to} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm hover:bg-accent"><I className="h-4 w-4 text-primary" />{i.label}</Link>
        ); })}
      </div>
    </div>
  );
}

/** Início pessoal: atalho para as pendências e para as telas que a pessoa mais usa. Só apresentação. */
export function InicioPessoal() {
  const fav = useFavoritos();
  const rec = useRecentes().filter((r) => !fav.includes(r) && r !== "/dashboard");
  return (
    <Card className="grid gap-4 p-4 md:grid-cols-[minmax(0,16rem)_1fr]">
      <Link to="/minhas-tarefas" className="flex flex-col justify-center gap-1 rounded-lg bg-primary-subtle p-4 text-primary hover:opacity-90">
        <span className="flex items-center gap-2 font-semibold"><ClipboardList className="h-5 w-5" />Minhas tarefas</span>
        <span className="flex items-center text-xs">Ver o que espera por você<ChevronRight className="h-4 w-4" /></span>
      </Link>
      <div className="grid min-w-0 gap-3">
        <Atalhos titulo="Favoritos" icone={Star} lista={fav} />
        <Atalhos titulo="Usadas recentemente" icone={History} lista={rec} />
        {!fav.length && !rec.length && <p className="self-center text-sm text-muted-foreground">Marque a estrela ao lado de uma tela no menu para ela aparecer aqui. As telas que você abrir também ficam aqui.</p>}
      </div>
    </Card>
  );
}
