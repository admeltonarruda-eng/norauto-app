import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { useRegistrosRh, num } from "@/components/rh-academy/dados";
import { useFilial } from "@/hooks/use-filial";
import { CLASSES_DESEMPENHO, classificarDesempenho } from "@/lib/rh-academy";

export const Route = createFileRoute("/_app/rh-academy/desempenho")({
  component: Desempenho,
  head: () => ({
    meta: [
      { title: "Desempenho — RH Academy | Norauto" },
      { name: "description", content: "Média de desempenho e potencial por ciclo e por filial, a partir das avaliações." },
      { property: "og:title", content: "Desempenho — RH Academy | Norauto" },
      { property: "og:description", content: "Médias de desempenho por ciclo e filial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function media(xs: (number | null)[]) {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null;
}

function agrupar(lista: { chave: string; d: number | null; p: number | null }[]) {
  const m = new Map<string, { d: (number | null)[]; p: (number | null)[] }>();
  for (const r of lista) {
    const g = m.get(r.chave) ?? { d: [], p: [] };
    g.d.push(r.d); g.p.push(r.p); m.set(r.chave, g);
  }
  return [...m.entries()].map(([nome, g]) => ({ nome, desempenho: media(g.d), potencial: media(g.p), n: g.d.length })).sort((a, b) => a.nome.localeCompare(b.nome));
}

function Grafico({ titulo, dados }: { titulo: string; dados: ReturnType<typeof agrupar> }) {
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold">{titulo}</h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="nome" tick={{ fontSize: 11 }} interval={0} />
            <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="desempenho" name="Desempenho" fill="var(--primary)" />
            <Bar dataKey="potencial" name="Potencial" fill="var(--muted-foreground)" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function Desempenho() {
  const aval = useRegistrosRh("rh_avaliacoes");
  const { todas } = useFilial();
  const nomeFilial = useMemo(() => new Map(todas.map((f) => [f.id, f.nome])), [todas]);
  const base = useMemo(() => (aval.data ?? []).map((a) => ({ a, d: num(a.dados.desempenho), p: num(a.dados.potencial) })).filter((x) => x.d != null || x.p != null), [aval.data]);
  if (aval.isLoading) return <Carregando cartao />;
  if (!base.length) return <EstadoVazio texto="Sem avaliações com nota." dica="Os gráficos aparecem quando houver avaliações com notas de desempenho ou potencial." />;
  const notas = base.map((x) => x.d).filter((x): x is number => x != null);
  const mediaD = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
  const cont = CLASSES_DESEMPENHO.map((c) => ({ nome: c, total: notas.filter((x) => classificarDesempenho(x) === c).length }));
  const destaques = cont[0]!.total, abaixo = cont[3]!.total;
  const cards = [
    { label: "Resultado médio", valor: mediaD == null ? "—" : mediaD.toFixed(2).replace(".", ","), dica: "Média do desempenho (1 a 5)", cls: mediaD != null && mediaD >= 4 ? "text-success" : "text-foreground" },
    { label: "Destaques", valor: String(destaques), dica: "Desempenho ≥ 4,5", cls: "text-success" },
    { label: "Abaixo do esperado", valor: String(abaixo), dica: "Desempenho < 3", cls: abaixo ? "text-destructive" : "text-foreground" },
  ];
  return (
    <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      {cards.map((k) => (
        <Card key={k.label} className="p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k.label}</p>
          <p className={`mt-2 text-2xl font-semibold tabular-nums ${k.cls}`}>{k.valor}</p>
          <p className="mt-1 text-xs text-muted-foreground">{k.dica}</p>
        </Card>
      ))}
    </div>
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold">Classificação (Destaque ≥ 4,5 · Acima ≥ 4 · Dentro ≥ 3 · Abaixo &lt; 3)</h2>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={cont}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="nome" tick={{ fontSize: 11 }} interval={0} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="total" name="Avaliações" fill="var(--primary)" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
    <div className="grid gap-4 lg:grid-cols-2">
      <Grafico titulo="Média por ciclo" dados={agrupar(base.map((x) => ({ chave: x.a.titulo, d: x.d, p: x.p })))} />
      <Grafico titulo="Média por filial" dados={agrupar(base.map((x) => ({ chave: nomeFilial.get(x.a.filial_id ?? "") ?? "—", d: x.d, p: x.p })))} />
    </div>
    </div>
  );
}
