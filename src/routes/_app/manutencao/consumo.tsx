import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { buscarTodas } from "@/lib/buscar-todas";
import { relatorioConsumo, detalharVariacao, TOLERANCIA_KM_FONTES, TOLERANCIA_KML_MODELO, type OsKmDet } from "@/lib/consumo-os";
import type { Abast } from "@/lib/abastecimento";

export const Route = createFileRoute("/_app/manutencao/consumo")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Consumo por veículo | Norauto" },
      { name: "description", content: "Km rodado nas O.S. comparado aos abastecimentos, com km/l por veículo e variações fora do padrão." },
      { property: "og:title", content: "Consumo por veículo | Norauto" },
      { property: "og:description", content: "Relacione o km das O.S. aos abastecimentos e veja consumos fora do padrão." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const num = (n: number | null, d = 0) => (n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const hoje = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const csvCel = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

function Page() {
  const [de, setDe] = useState(() => `${hoje().slice(0, 7)}-01`);
  const [ate, setAte] = useState(hoje);
  const [busca, setBusca] = useState("");
  const [soAlertas, setSoAlertas] = useState(false);

  const q = useQuery({
    queryKey: ["consumo-os", de, ate],
    queryFn: async () => {
      const [abast, os, veics] = await Promise.all([
        buscarTodas<Abast>((a, b) => supabase.from("frota_abastecimentos").select("veiculo_id,placa,data,litros,valor_total,km,combustivel").gte("data", de).lte("data", ate).order("data").order("id").range(a, b) as never),
        buscarTodas<OsKmDet>((a, b) => supabase.from("manut_os").select("veiculo_id,numero,tipo,aberta_em,km_abertura,km_fechamento").neq("status", "cancelada").gte("aberta_em", `${de}T00:00:00-03:00`).lte("aberta_em", `${ate}T23:59:59-03:00`).order("aberta_em").order("id").range(a, b) as never),
        buscarTodas<{ id: string; placa: string; modelo: string | null }>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo").order("id").range(a, b) as never),
      ]);
      return { abast, os, linhas: relatorioConsumo(abast, os, new Map(veics.map((v) => [v.id, { placa: v.placa, modelo: v.modelo ?? "SEM MODELO" }]))) };
    },
  });

  const linhas = useMemo(() => {
    const b = busca.trim().toUpperCase().replace(/-/g, "");
    return (q.data?.linhas ?? []).filter((l) => (!soAlertas || l.alertas.length) && (!b || l.placa.toUpperCase().includes(b)));
  }, [q.data, busca, soAlertas]);
  const pag = usePaginacao(linhas);
  const [aberto, setAberto] = useState<string | null>(null);
  const comAlerta = (q.data?.linhas ?? []).filter((l) => l.alertas.length).length;

  const exportar = () => {
    const out = [["Placa", "Modelo", "Litros", "Valor (R$)", "Km abastecimentos", "Km O.S.", "Qtd O.S.", "Diferença km (%)", "Km/l", "Média do modelo (km/l)", "Alertas"]];
    for (const l of linhas) out.push([l.placa, l.modelo, num(l.litros, 2), num(l.valor, 2), num(l.kmAbast), num(l.kmOs), String(l.qtdOs), l.difKmPct == null ? "—" : num(l.difKmPct * 100, 1), num(l.kml, 2), num(l.mediaModelo, 2), l.alertas.join(" | ")]);
    const blob = new Blob(["\ufeff" + out.map((r) => r.map(csvCel).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `consumo-por-veiculo_${de}_${ate}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[auto_auto_1fr_auto_auto] lg:items-end">
        <div><Label htmlFor="c-de">De</Label><Input id="c-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="c-ate">até</Label><Input id="c-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div className="relative"><Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar placa" className="pl-8" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <Button variant={soAlertas ? "default" : "outline"} aria-pressed={soAlertas} onClick={() => setSoAlertas(!soAlertas)}>Só fora do padrão ({comAlerta})</Button>
        <Button variant="outline" onClick={exportar} disabled={!linhas.length}><Download className="mr-1 h-4 w-4" />Exportar CSV</Button>
      </Card>
      <p className="text-xs text-muted-foreground">Fora do padrão: km/l {Math.round(TOLERANCIA_KML_MODELO * 100)}% pior que a média do mesmo modelo, ou km das O.S. diferente do km dos abastecimentos em mais de {Math.round(TOLERANCIA_KM_FONTES * 100)}%. Km das O.S. = maior − menor km registrado nas O.S. do período; km dos abastecimentos = último − primeiro hodômetro.</p>
      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />
        : q.isLoading ? <CarregandoInline />
        : linhas.length === 0 ? <Card className="p-6 text-center text-sm text-muted-foreground">Nenhum veículo com abastecimento no período.</Card>
        : (
          <Card className="overflow-x-auto p-0">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Placa</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Km abastec.</TableHead><TableHead className="text-right">Km O.S.</TableHead>
                <TableHead className="text-right">Dif. km</TableHead><TableHead className="text-right">Km/l</TableHead><TableHead className="text-right">Média modelo</TableHead><TableHead>Situação</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {pag.itens.map((l) => (
                  <Fragment key={l.veiculo_id}>
                  <TableRow>
                    <TableCell><b>{l.placa}</b><div className="text-xs text-muted-foreground">{l.modelo}</div></TableCell>
                    <TableCell className="text-right">{num(l.litros, 2)}</TableCell><TableCell className="text-right">{num(l.kmAbast)}</TableCell>
                    <TableCell className="text-right">{num(l.kmOs)}<div className="text-xs text-muted-foreground">{l.qtdOs} O.S.</div></TableCell>
                    <TableCell className="text-right">{l.difKmPct == null ? "—" : `${num(l.difKmPct * 100, 1)}%`}</TableCell>
                    <TableCell className="text-right">{num(l.kml, 2)}</TableCell><TableCell className="text-right">{num(l.mediaModelo, 2)}</TableCell>
                    <TableCell>{l.alertas.length ? <div className="flex flex-col gap-1">{l.alertas.map((a) => <Badge key={a} variant="destructive" className="w-fit whitespace-normal">{a}</Badge>)}</div> : <Badge variant="secondary">No padrão</Badge>}
                      {l.alertas.length > 0 && <Button size="sm" variant="link" className="h-auto p-0" aria-expanded={aberto === l.veiculo_id} onClick={() => setAberto(aberto === l.veiculo_id ? null : l.veiculo_id)}>{aberto === l.veiculo_id ? "Fechar análise" : "Ver análise"}</Button>}</TableCell>
                  </TableRow>
                  {aberto === l.veiculo_id && q.data && <TableRow><TableCell colSpan={8} className="bg-muted/40"><Detalhe d={detalharVariacao(q.data.abast.filter((a) => a.veiculo_id === l.veiculo_id), q.data.os.filter((o) => o.veiculo_id === l.veiculo_id), l.mediaModelo)} /></TableCell></TableRow>}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
            <div className="p-3"><Paginacao {...pag} /></div>
          </Card>
        )}
    </div>
  );
}

const dataBr = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("pt-BR") : "—");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });

function Detalhe({ d }: { d: ReturnType<typeof detalharVariacao> }) {
  const ab = d.abastecimentos.filter((a) => a.motivo).length, os = d.os.filter((o) => o.motivo).length;
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium">{ab} abastecimento(s) e {os} O.S. explicam a variação (destacados).</p>
      <div className="overflow-x-auto">
        <p className="mb-1 font-semibold">Abastecimentos</p>
        <Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead className="text-right">Km</TableHead><TableHead className="text-right">Km do trecho</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Km/l</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
          <TableBody>{d.abastecimentos.map((a, i) => (
            <TableRow key={i} className={a.motivo ? "bg-destructive/10" : undefined}>
              <TableCell>{dataBr(a.data)}</TableCell><TableCell className="text-right">{num(a.km)}</TableCell><TableCell className="text-right">{num(a.kmTrecho)}</TableCell>
              <TableCell className="text-right">{num(a.litros, 2)}</TableCell><TableCell className="text-right">{num(a.kml, 2)}</TableCell><TableCell className="text-right">{brl(a.valor)}</TableCell>
              <TableCell>{a.motivo ?? "—"}</TableCell>
            </TableRow>))}</TableBody></Table>
      </div>
      <div className="overflow-x-auto">
        <p className="mb-1 font-semibold">O.S. do período</p>
        {d.os.length === 0 ? <p className="text-muted-foreground">Nenhuma O.S. no período.</p> : (
          <Table><TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Tipo</TableHead><TableHead>Abertura</TableHead><TableHead className="text-right">Km abertura</TableHead><TableHead className="text-right">Km fechamento</TableHead><TableHead className="text-right">Km rodado</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
            <TableBody>{d.os.map((o, i) => (
              <TableRow key={i} className={o.motivo ? "bg-destructive/10" : undefined}>
                <TableCell>{o.numero ?? "—"}</TableCell><TableCell className="capitalize">{o.tipo ?? "—"}</TableCell><TableCell>{dataBr(o.aberta_em)}</TableCell>
                <TableCell className="text-right">{num(o.km_abertura)}</TableCell><TableCell className="text-right">{num(o.km_fechamento)}</TableCell><TableCell className="text-right">{num(o.rodado)}</TableCell>
                <TableCell>{o.motivo ?? "—"}</TableCell>
              </TableRow>))}</TableBody></Table>)}
      </div>
    </div>
  );
}
