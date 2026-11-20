import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, brlK, dataBr, pct, useCarteira } from "@/components/financiamento/dados";
import { MODO_LABEL, simular, type ModoSimulacao } from "@/lib/financiamento";

export const Route = createFileRoute("/_app/financiamento/simulador")({
  component: Simulador,
  head: () => ({
    meta: [
      { title: "Simulador de amortização · Financiamento | Norauto" },
      { name: "description", content: "Simule amortização extraordinária (reduzir prazo ou parcela) e quitação total, com a economia de juros e o novo fluxo de parcelas." },
      { property: "og:title", content: "Simulador · Financiamento | Norauto" },
      { property: "og:description", content: "Cenários de amortização e quitação lado a lado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const MODOS: ModoSimulacao[] = ["reduzir_prazo", "reduzir_parcela", "quitacao"];

function Simulador() {
  const { contratos, hoje, carregando } = useCarteira();
  const ativos = contratos.filter((c) => c.resumo.saldo.total > 0.01);
  const [id, setId] = useState("");
  const [data, setData] = useState(hoje);
  const [valor, setValor] = useState("100000");
  const [ver, setVer] = useState<ModoSimulacao>("reduzir_prazo");
  useEffect(() => { if (!id && ativos[0]) setId(ativos[0].id); }, [ativos, id]);
  const c = ativos.find((x) => x.id === id);
  const v = Number(valor.replace(/\./g, "").replace(",", ".")) || 0;
  const sims = useMemo(() => (c ? MODOS.map((m) => simular(c, data, v, m)) : []), [c, data, v]);
  if (carregando) return <Skeleton className="h-64" />;
  if (!ativos.length) return <Card className="p-6 text-sm text-muted-foreground">Nenhum contrato com saldo para simular.</Card>;
  const escolhido = sims.find((s) => s.modo === ver);
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div><Label>Contrato</Label>
          <Select value={id} onValueChange={setId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ativos.map((x) => <SelectItem key={x.id} value={x.id}>{x.numero} · {x.credor} · {brlK(x.resumo.saldo.total)}</SelectItem>)}</SelectContent></Select>
        </div>
        <div><Label>Data do aporte</Label><Input type="date" value={data} min={hoje} onChange={(e) => setData(e.target.value || hoje)} /></div>
        <div><Label>Valor da amortização extraordinária (R$)</Label><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
        {c && <p className="text-xs text-muted-foreground sm:col-span-3">Saldo para quitar em {dataBr(data)}: {brl(sims[0]?.saldoNaData)} · taxa {pct(c.resumo.taxaTotal)} a.a. · CET {pct(c.resumo.cet)} a.a. · {c.resumo.parcelasRestantes} parcela(s) restantes.</p>}
      </Card>
      <div className="grid gap-3 md:grid-cols-3">
        {sims.map((s) => (
          <button aria-pressed={ver === s.modo} key={s.modo} onClick={() => setVer(s.modo)} className={`rounded-lg border p-4 text-left ${ver === s.modo ? "border-primary ring-1 ring-primary" : ""}`}>
            <p className="text-sm font-semibold">{MODO_LABEL[s.modo]}</p>
            <p className="mt-2 text-2xl font-bold text-success tabular-nums">{brl(s.economia)}</p>
            <p className="text-xs text-muted-foreground">de juros evitados</p>
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Aporte</dt><dd className="tabular-nums">{brl(s.valorAporte)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Juros futuros</dt><dd className="tabular-nums">{brl(s.jurosFuturosAntes)} → {brl(s.jurosFuturosDepois)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Parcelas</dt><dd className="tabular-nums">{s.parcelasAntes} → {s.parcelasDepois}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Parcela média</dt><dd className="tabular-nums">{s.novaParcelaMedia ? brl(s.novaParcelaMedia) : "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Juros evitados ÷ aporte</dt><dd className="tabular-nums">{s.valorAporte ? pct(s.economia / s.valorAporte, 1) : "—"}</dd></div>
            </dl>
          </button>
        ))}
      </div>
      {sims.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Quanto de juros cada cenário gera? (R$)</h3>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={sims.map((s) => ({ nome: MODO_LABEL[s.modo], antes: s.jurosFuturosAntes, depois: s.jurosFuturosDepois }))}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="nome" fontSize={12} /><YAxis fontSize={11} tickFormatter={(x) => brlK(x)} width={80} />
                <Tooltip formatter={(x: number) => brl(x)} /><Legend />
                <Bar dataKey="antes" name="Sem aporte" fill="var(--color-muted-foreground)" />
                <Bar dataKey="depois" name="Com o cenário" fill="var(--color-primary)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      {escolhido && escolhido.fluxo.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Novo fluxo — {MODO_LABEL[escolhido.modo]}</h3>
          <div className="max-h-96 overflow-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Nº</TableHead><TableHead>Vencimento</TableHead><TableHead className="text-right">Principal</TableHead><TableHead className="text-right">Juros</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Saldo após</TableHead></TableRow></TableHeader>
              <TableBody>{escolhido.fluxo.map((p) => <TableRow key={p.numero}><TableCell>{p.numero}</TableCell><TableCell>{dataBr(p.vencimento)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.principal)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.juros)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.total)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.saldoApos)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">Simulação pelas mesmas datas e taxas do contrato; não grava nada. Confirme com o banco eventuais tarifas de liquidação antecipada.</p>
    </div>
  );
}
