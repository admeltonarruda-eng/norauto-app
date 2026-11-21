import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { useColaboradoresRh, useRegistrosRh, num, type RegistroRh } from "@/components/rh-academy/dados";
import { QUADRANTES, quadrante9Box } from "@/lib/rh-academy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/rh-academy/nine-box")({
  component: NineBox,
  head: () => ({
    meta: [
      { title: "Matriz 9BOX — RH Academy | Norauto" },
      { name: "description", content: "Matriz desempenho × potencial calculada da avaliação mais recente de cada colaborador." },
      { property: "og:title", content: "Matriz 9BOX — RH Academy | Norauto" },
      { property: "og:description", content: "Desempenho × potencial por colaborador." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const TOM: Record<string, string> = {
  "3-3": "bg-success/20", "2-3": "bg-success/10", "3-2": "bg-success/10",
  "1-1": "bg-destructive/15", "1-2": "bg-warning/15", "2-1": "bg-warning/15",
};

function NineBox() {
  const aval = useRegistrosRh("rh_avaliacoes");
  const colabs = useColaboradoresRh();
  const nome = useMemo(() => new Map((colabs.data ?? []).map((c) => [c.id, c.nome])), [colabs.data]);
  const caixas = useMemo(() => {
    const ultima = new Map<string, RegistroRh>();
    for (const a of aval.data ?? []) {
      if (!a.colaborador_id) continue;
      const atual = ultima.get(a.colaborador_id);
      if (!atual || (a.data ?? a.created_at) > (atual.data ?? atual.created_at)) ultima.set(a.colaborador_id, a);
    }
    const m = new Map<string, string[]>();
    for (const a of ultima.values()) {
      const q = quadrante9Box(num(a.dados.desempenho), num(a.dados.potencial));
      if (!q) continue;
      const k = `${q.d}-${q.p}`;
      m.set(k, [...(m.get(k) ?? []), nome.get(a.colaborador_id!) ?? "—"]);
    }
    return m;
  }, [aval.data, nome]);

  if (aval.isLoading || colabs.isLoading) return <Carregando cartao />;
  if (caixas.size === 0) return <EstadoVazio texto="Nenhuma avaliação com desempenho e potencial." dica="Lance avaliações na aba Avaliações com as notas de desempenho e potencial (1 a 5)." />;

  return (
    <Card className="p-4">
      <div className="flex gap-2">
        <div className="flex w-6 items-center justify-center"><span className="-rotate-90 whitespace-nowrap text-xs text-muted-foreground">Potencial →</span></div>
        <div className="grid flex-1 grid-cols-3 gap-2">
          {[3, 2, 1].flatMap((p) => [1, 2, 3].map((d) => {
            const k = `${d}-${p}`;
            const nomes = caixas.get(k) ?? [];
            return (
              <div key={k} className={cn("min-h-28 rounded-md border p-2", TOM[k] ?? "bg-muted/40")}>
                <div className="flex items-center justify-between text-xs font-semibold"><span>{QUADRANTES[k]}</span><span className="tabular-nums">{nomes.length}</span></div>
                <ul className="mt-1 space-y-0.5 text-xs">{nomes.slice().sort().map((n, i) => <li key={i} className="truncate">{n}</li>)}</ul>
              </div>
            );
          }))}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">Desempenho →  (notas 1–5: até 2,4 baixo · 2,5–3,9 médio · 4+ alto; vale a avaliação mais recente)</p>
    </Card>
  );
}
