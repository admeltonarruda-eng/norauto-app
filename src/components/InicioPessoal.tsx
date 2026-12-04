import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { minhasTarefasQuery } from "@/lib/minhas-tarefas/consulta";
import { ClipboardList, ChevronRight, Star, History } from "lucide-react";
import { Card } from "@/components/ui/card";
import { QueryErrorCard } from "@/components/QueryErrorCard";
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
  const { user, roles, rolesLoading } = useAuth();
  const q = useQuery(minhasTarefasQuery(user?.id, roles, !rolesLoading));
  const total = (q.data ?? []).reduce((n, g) => n + g.total, 0);
  const fav = useFavoritos();
  const rec = useRecentes().filter((r) => !fav.includes(r) && r !== "/dashboard");
  return (
    <Card className="grid gap-4 p-4 md:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-primary-subtle p-4">
        <Link to="/minhas-tarefas" className="flex items-center justify-between gap-2 font-semibold text-primary hover:underline">
          <span className="flex items-center gap-2"><ClipboardList className="h-5 w-5" />Minhas pendências</span>
          <span className="flex items-center gap-1">{q.error ? "!" : q.data ? total : <span className="h-4 w-6 animate-pulse rounded bg-primary/20" aria-label="Carregando" />}<ChevronRight className="h-4 w-4" /></span>
        </Link>
        {q.dataUpdatedAt > 0 && (
          <p className="text-xs text-muted-foreground">
            Atualizado às {new Date(q.dataUpdatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{q.isFetching ? " · atualizando…" : ""}
          </p>
        )}
        {q.error && <QueryErrorCard error={q.error} onRetry={() => { q.refetch(); }} />}
        {!q.error && q.data && (q.data.length ? (
          <ul className="space-y-1 text-sm">
            {q.data.slice().sort((a, b) => b.total - a.total).map((g) => (
              <li key={g.chave}><Link to={g.to} className="flex justify-between gap-2 hover:underline"><span className="truncate">{g.nome}</span><b className="shrink-0">{g.total}</b></Link></li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nada esperando por você agora.</p>)}
      </div>
      <div className="grid min-w-0 gap-3">
        <Atalhos titulo="Favoritos" icone={Star} lista={fav} />
        <Atalhos titulo="Usadas recentemente" icone={History} lista={rec} />
        {!fav.length && !rec.length && <p className="self-center text-sm text-muted-foreground">Marque a estrela ao lado de uma tela no menu para ela aparecer aqui. As telas que você abrir também ficam aqui.</p>}
      </div>
    </Card>
  );
}
