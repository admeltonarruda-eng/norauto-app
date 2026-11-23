import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { KpiCard } from "@/components/dados/KpiCard";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { brlValor, AUSENTE } from "@/lib/format";
import { cards, csv, histogramaScore, rankingMotoristas, rankingPostos, rankingVeiculos, seriePreco, topAchados, type LinhaPainel } from "@/lib/revisao-preco/painel";
import { dadosPainel } from "@/lib/revisao-preco/painel.functions";
import { gerarPdfPainel, type SecaoPdf } from "@/lib/revisao-preco/painel-pdf";

const hoje = () => new Date().toISOString().slice(0, 10);
const menos = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const pct = (v: number | null | undefined) => (v == null ? AUSENTE : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`);
const num = (v: number | null | undefined, c = 0) => (v == null ? AUSENTE : v.toLocaleString("pt-BR", { maximumFractionDigits: c, minimumFractionDigits: c }));
const baixar = (b: Blob, n: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

export function PainelIndicadores() {
  const [f, setF] = useState({ de: menos(30), ate: hoje(), filial: "", produto: "", posto: "" });
  const buscar = useServerFn(dadosPainel);
  const filiais = useQuery({ queryKey: ["rp-fila-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [] });
  const q = useQuery({ queryKey: ["rp-painel", f.de, f.ate, f.filial], queryFn: async () => JSON.parse(await buscar({ data: { de: f.de, ate: f.ate, filial_id: f.filial || null } })) as LinhaPainel[] });
  const todas = q.data ?? [];
  const produtos = useMemo(() => [...new Set(todas.map((x) => x.produto).filter(Boolean))].sort() as string[], [todas]);
  const nomeFilial = (id: string | null) => (filiais.data ?? []).find((fl) => fl.id === id)?.nome ?? "sem filial";
  const postos = useMemo(() => [...new Map(todas.filter((x) => x.posto).map((x) => [`${x.posto}|${x.filial_id ?? ""}`, { v: `${x.posto}|${x.filial_id ?? ""}`, l: `${x.posto} — ${nomeFilial(x.filial_id)}` }])).values()].sort((a, b) => a.l.localeCompare(b.l)), [todas, filiais.data]);
  const l = useMemo(() => todas.filter((x) => (!f.produto || x.produto === f.produto) && (!f.posto || `${x.posto}|${x.filial_id ?? ""}` === f.posto)), [todas, f.produto, f.posto]);
  const c = useMemo(() => cards(l), [l]);
  const serie = useMemo(() => seriePreco(l), [l]), hist = useMemo(() => histogramaScore(l), [l]), top = useMemo(() => topAchados(l), [l]);
  const rp = useMemo(() => rankingPostos(l), [l]), rv = useMemo(() => rankingVeiculos(l), [l]), rm = useMemo(() => rankingMotoristas(l), [l]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value, ...(k === "filial" ? { posto: "" } : {}) }));
  const periodo = `${f.de.split("-").reverse().join("/")} a ${f.ate.split("-").reverse().join("/")}`;

  const secoes = (): SecaoPdf[] => [
    { titulo: "Indicadores", cab: ["Indicador", "Valor"], linhas: [["Abastecimentos", c.total], ["Litros", num(c.litros, 2)], ["Custo total", brlValor(c.custo)], ["Preço médio/L", c.preco_medio == null ? AUSENTE : brlValor(c.preco_medio)], ["Taxa de retenção", pct(c.taxa_retencao)], ["Taxa de bloqueio", pct(c.taxa_bloqueio)], ["Falso positivo estimado", pct(c.falso_positivo)], ["Tempo médio de fila (h)", num(c.tempo_fila_h, 1)]] },
    { titulo: "Top 10 achados", cab: ["Código", "Lançamentos"], linhas: top.map((x) => [x.codigo, x.qtd]) },
    { titulo: "Postos", cab: ["Posto", "Desvio médio", "Incidência de alerta", "Lançamentos"], linhas: rp.map((x) => [x.posto, pct(x.desvio_medio), pct(x.incidencia), x.n]) },
    { titulo: "Veículos — queda de rendimento", cab: ["Placa", "Queda média", "Ocorrências"], linhas: rv.map((x) => [x.placa, pct(x.queda_media), x.ocorrencias]) },
    { titulo: "Motoristas — desvio de padrão", cab: ["Motorista", "Desvio médio", "Ocorrências"], linhas: rm.map((x) => [x.motorista, pct(x.desvio_medio), x.ocorrencias]) },
  ];
  const exportarCsv = () => baixar(new Blob(["\ufeff" + secoes().map((s) => `${s.titulo}\n${csv(s.cab, s.linhas)}`).join("\n\n")], { type: "text/csv;charset=utf-8" }), `painel-revisao-preco-${f.de}-${f.ate}.csv`);
  const exportarPdf = async () => baixar(await gerarPdfPainel("Painel de indicadores — Revisão de Preço por Litro", `Período ${periodo}${f.produto ? ` · ${f.produto}` : ""}${f.posto ? ` · ${postos.find((x) => x.v === f.posto)?.l ?? ""}` : ""}`, secoes()), `painel-revisao-preco-${f.de}-${f.ate}.pdf`);

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="space-y-1"><Label htmlFor="de">De</Label><Input id="de" type="date" value={f.de} onChange={set("de")} /></div>
        <div className="space-y-1"><Label htmlFor="ate">Até</Label><Input id="ate" type="date" value={f.ate} onChange={set("ate")} /></div>
        <div className="space-y-1"><Label htmlFor="filial">Filial</Label><NativeSelect id="filial" className="w-full" value={f.filial} onChange={set("filial")}><option value="">Todas</option>{(filiais.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="produto">Produto</Label><NativeSelect id="produto" className="w-full" value={f.produto} onChange={set("produto")}><option value="">Todos</option>{produtos.map((x) => <option key={x}>{x}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="posto">Posto</Label><NativeSelect id="posto" className="w-full" value={f.posto} onChange={set("posto")}><option value="">Todos</option>{postos.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</NativeSelect></div>
        <div className="flex items-end gap-2"><Button variant="outline" size="sm" onClick={exportarCsv} disabled={!l.length}><Download className="h-4 w-4" />CSV</Button><Button variant="outline" size="sm" onClick={exportarPdf} disabled={!l.length}><FileText className="h-4 w-4" />PDF</Button></div>
      </Card>
      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Carregando cartao /> : !l.length ? <EstadoVazio texto="Nenhum abastecimento no período e filtros escolhidos." /> : (<>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard titulo="Abastecimentos" valor={num(c.total)} periodo={periodo} extra={`${num(c.avaliados)} avaliados`} />
          <KpiCard titulo="Litros" valor={num(c.litros, 2)} periodo={periodo} />
          <KpiCard titulo="Custo total" valor={brlValor(c.custo)} periodo={periodo} />
          <KpiCard titulo="Preço médio por litro" valor={c.preco_medio == null ? AUSENTE : brlValor(c.preco_medio)} periodo={periodo} />
          <KpiCard titulo="Taxa de retenção" valor={pct(c.taxa_retencao)} periodo={periodo} dica="Retidos ÷ avaliados" />
          <KpiCard titulo="Taxa de bloqueio" valor={pct(c.taxa_bloqueio)} periodo={periodo} dica="Bloqueados ÷ avaliados" />
          <KpiCard titulo="Falso positivo estimado" valor={pct(c.falso_positivo)} periodo={periodo} dica="Retidos/bloqueados que o analista aprovou ÷ retidos/bloqueados já decididos" extra={`${num(c.julgados)} decididos`} />
          <KpiCard titulo="Tempo médio de fila" valor={c.tempo_fila_h == null ? AUSENTE : `${num(c.tempo_fila_h, 1)} h`} periodo={periodo} dica="Da avaliação até a decisão humana final" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold">Preço médio por litro × referência <span className="font-normal text-muted-foreground">· {f.filial ? (filiais.data ?? []).find((x) => x.id === f.filial)?.nome ?? "filial" : "todas as filiais"}{f.posto ? ` · ${postos.find((x) => x.v === f.posto)?.l ?? ""}` : ""}</span></h3><div className="h-64"><ResponsiveContainer><LineChart data={serie}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="data" tickFormatter={(d: string) => d.slice(8, 10) + "/" + d.slice(5, 7)} fontSize={11} /><YAxis domain={["auto", "auto"]} fontSize={11} /><Tooltip formatter={(v: number) => brlValor(v)} /><Legend /><Line dataKey="preco" name="Preço médio" stroke="hsl(var(--primary))" dot={false} connectNulls /><Line dataKey="referencia" name="Referência" stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" dot={false} connectNulls /></LineChart></ResponsiveContainer></div></Card>
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold">Distribuição de score</h3><div className="h-64"><ResponsiveContainer><BarChart data={hist}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="faixa" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="n" name="Lançamentos" fill="hsl(var(--primary))" /></BarChart></ResponsiveContainer></div></Card>
          <Card className="p-4 lg:col-span-2"><h3 className="mb-2 text-sm font-semibold">Top 10 códigos de achado</h3><div className="h-72"><ResponsiveContainer><BarChart data={top} layout="vertical" margin={{ left: 80 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" allowDecimals={false} fontSize={11} /><YAxis type="category" dataKey="codigo" fontSize={11} width={160} /><Tooltip /><Bar dataKey="qtd" name="Lançamentos" fill="hsl(var(--primary))" /></BarChart></ResponsiveContainer></div></Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Ranking titulo="Postos — desvio de preço e alertas" cab={["Posto", "Desvio", "Alertas"]} linhas={rp.map((x) => [x.posto, pct(x.desvio_medio), pct(x.incidencia)])} />
          <Ranking titulo="Veículos — queda de rendimento" cab={["Placa", "Queda", "Ocorr."]} linhas={rv.map((x) => [x.placa, pct(x.queda_media), String(x.ocorrencias)])} />
          <Ranking titulo="Motoristas — desvio de padrão" cab={["Motorista", "Desvio", "Ocorr."]} linhas={rm.map((x) => [x.motorista, pct(x.desvio_medio), String(x.ocorrencias)])} />
        </div>
      </>)}
    </div>
  );
}

function Ranking({ titulo, cab, linhas }: { titulo: string; cab: string[]; linhas: string[][] }) {
  return (<Card className="p-4"><h3 className="mb-2 text-sm font-semibold">{titulo}</h3>{linhas.length ? (
    <Table><TableHeader><TableRow>{cab.map((h, i) => <TableHead key={h} className={i ? "text-right" : ""}>{h}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{linhas.map((r, i) => <TableRow key={i}>{r.map((v, j) => <TableCell key={j} className={j ? "text-right tabular-nums" : "max-w-40 truncate"}>{v}</TableCell>)}</TableRow>)}</TableBody></Table>
  ) : <p className="text-sm text-muted-foreground">Sem alertas desse tipo no período.</p>}</Card>);
}
