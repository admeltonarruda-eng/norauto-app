import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { custoPorTomador } from "@/lib/epi";
import { useColabsEpi, useEntregasEpi, useItensEpi } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/epi/custos")({
  component: Custos,
  head: () => ({
    meta: [
      { title: "Custo de EPI e uniformes por cliente | Norauto" },
      { name: "description", content: "Custo das entregas de EPI e uniformes lançadas por cliente (quantidade × preço do item)." },
      { property: "og:title", content: "Custo de EPI e uniformes por cliente | Norauto" },
      { property: "og:description", content: "Linhas lançadas, peças e custo de EPI e uniformes por cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Custos() {
  const colabs = useColabsEpi(); const entregas = useEntregasEpi(); const itens = useItensEpi();
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const linhas = useMemo(() => custoPorTomador({
    colaboradores: colabs.data ?? [],
    itens: (itens.data ?? []) as { id: string; custo_unitario?: number | null }[],
    entregas: (entregas.data ?? []).filter((e) => (!de || e.entregue_em >= de) && (!ate || e.entregue_em <= ate)) as never,
  }), [colabs.data, entregas.data, itens.data, de, ate]);
  const err = colabs.error || entregas.error || itens.error;
  if (err) return <QueryErrorCard error={err} onRetry={() => { colabs.refetch(); entregas.refetch(); itens.refetch(); }} />;
  const t = linhas.reduce((a, r) => ({ linhas: a.linhas + r.linhas, pecas: a.pecas + r.pecas, epi: a.epi + r.epi, uniforme: a.uniforme + r.uniforme, total: a.total + r.total, semCusto: a.semCusto + r.semCusto }), { linhas: 0, pecas: 0, epi: 0, uniforme: 0, total: 0, semCusto: 0 });
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b px-4 py-2">
        <div>
          <p className="text-sm font-semibold">Custo por cliente</p>
          <p className="text-xs text-muted-foreground">Cada entrega lançada (não anulada) vale quantidade × custo unitário do item no momento da entrega. Cadastre o custo em "Itens e prazos".</p>
        </div>
        <div className="flex gap-2">
          <div><Label className="text-xs">De</Label><Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div><Label className="text-xs">Até</Label><Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Cliente</TableHead><TableHead className="text-right">Linhas lançadas</TableHead><TableHead className="text-right">Peças</TableHead>
            <TableHead className="text-right">EPI</TableHead><TableHead className="text-right">Uniformes</TableHead><TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Custo médio/linha</TableHead><TableHead className="text-right">Linhas sem custo</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {linhas.map((r) => (
              <TableRow key={r.tomador}>
                <TableCell className="font-medium">{r.tomador}</TableCell>
                <TableCell className="text-right">{r.linhas}</TableCell><TableCell className="text-right">{r.pecas}</TableCell>
                <TableCell className="text-right">{brl(r.epi)}</TableCell><TableCell className="text-right">{brl(r.uniforme)}</TableCell>
                <TableCell className="text-right font-semibold">{brl(r.total)}</TableCell>
                <TableCell className="text-right">{r.linhas - r.semCusto ? brl(r.total / (r.linhas - r.semCusto)) : "—"}</TableCell>
                <TableCell className={`text-right ${r.semCusto ? "text-warning-foreground" : ""}`}>{r.semCusto}</TableCell>
              </TableRow>
            ))}
            {!linhas.length && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">Nenhuma entrega no período.</TableCell></TableRow>}
          </TableBody>
          <TableFooter><TableRow>
            <TableCell>Total</TableCell><TableCell className="text-right">{t.linhas}</TableCell><TableCell className="text-right">{t.pecas}</TableCell>
            <TableCell className="text-right">{brl(t.epi)}</TableCell><TableCell className="text-right">{brl(t.uniforme)}</TableCell>
            <TableCell className="text-right">{brl(t.total)}</TableCell><TableCell /><TableCell className="text-right">{t.semCusto}</TableCell>
          </TableRow></TableFooter>
        </Table>
      </div>
    </Card>
  );
}
