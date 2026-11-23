import { ChartScroller } from "@/components/ChartScroller";
import { createFileRoute, Link } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { CabecalhoModulo } from "@/components/dados";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ClipboardList, Droplets, Gauge, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { SemPermissao, useContratos } from "@/components/sgg/shared";
import { PODE_VER, useVeiculos } from "@/components/manutencao/shared";
import { PainelDesempenho } from "@/components/manutencao/PainelDesempenho";
import { PainelCompras } from "@/components/manutencao/PainelCompras";
import { VeiculosParados } from "@/components/manutencao/VeiculosParados";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { indicadoresPorVeiculo, mesesEntre, seriePorMes, totaisPainel, type CustoExtra, type OsPainel } from "@/lib/painel-manutencao";
import type { LancVeiculo } from "@/lib/relatorio-veiculo";

export const Route = createFileRoute("/_app/painel-manutencao")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Painel de manutenção e custos | Norauto Gestão" },
      { name: "description", content: "Tempo parado, tempo em cada etapa até a liberação, disponibilidade, MTTR, MTBF e custos da manutenção da frota Norauto." },
      { property: "og:title", content: "Painel de manutenção e custos | Norauto Gestão" },
      { property: "og:description", content: "Indicadores de desempenho da manutenção: tempo parado, etapas da esteira, disponibilidade, MTTR, MTBF e custos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const brl = (v: number | null | undefined, d = 2) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: d, maximumFractionDigits: d }));
const nf = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const mesAtual = () => new Date().toISOString().slice(0, 7);
const mesMenos = (m: string, n: number) => { const [y, mm] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mm - 1 - n, 1)); return d.toISOString().slice(0, 7); };
const fimDoMes = (m: string) => { const [y, mm] = m.split("-").map(Number); return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); };
const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";

async function paginar<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function Page() {
  const { isAnyRole, rolesLoading } = useAuth();
  const [fim, setFim] = useState(mesAtual());
  const [ini, setIni] = useState(mesMenos(mesAtual(), 11));
  const [contrato, setContrato] = useState("");
  const meses = useMemo(() => (ini <= fim ? mesesEntre(ini, fim) : mesesEntre(fim, ini)), [ini, fim]);
  const inicio = `${meses[0]}-01`, termino = fimDoMes(meses[meses.length - 1]);
  // Um mês antes do período: base do hodômetro para os km do primeiro mês.
  const antes = `${mesMenos(meses[0], 1)}-01`;

  const veiculos = useVeiculos();
  const contratos = useContratos();
  const lancQ = useQuery({
    queryKey: ["painel-manut", "abastecimentos", antes, termino],
    queryFn: () => paginar<LancVeiculo>((a, b) => supabase.from("frota_abastecimentos").select("veiculo_id,placa,data,litros,valor_total,km,combustivel,posto_id,posto")
      .gte("data", antes).lte("data", termino).order("data").order("id").range(a, b) as unknown as PromiseLike<{ data: LancVeiculo[] | null; error: unknown }>),
  });
  const osQ = useQuery({
    queryKey: ["manut-os", "painel", inicio, termino],
    queryFn: () => paginar<OsPainel>((a, b) => supabase.from("manut_os").select("id,veiculo_id,tipo,status,aberta_em,contract_id")
      .gte("aberta_em", inicio).lte("aberta_em", `${termino}T23:59:59`).order("aberta_em").range(a, b)),
  });
  const extrasQ = useQuery({
    queryKey: ["painel-manut", "custos", inicio, termino],
    queryFn: async () => {
      const [pd, ald] = await Promise.all([
        buscarTodas((a, b) => supabase.from("frota_pneu_movimentos").select("veiculo_id,data,custo").gt("custo", 0).gte("data", inicio).lte("data", termino).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("frota_alinhamentos").select("veiculo_id,data,custo").gt("custo", 0).gte("data", inicio).lte("data", termino).order("id").range(a, b)),
      ]);
      const p = { data: pd }, al = { data: ald };
      return [
        ...(p.data ?? []).map((x) => ({ ...x, origem: "pneus" as const })),
        ...(al.data ?? []).map((x) => ({ ...x, origem: "alinhamento" as const })),
      ] as CustoExtra[];
    },
  });

  const filtrado = useMemo(() => {
    const vs = (veiculos.data ?? []).filter((v) => !contrato || v.contract_id === contrato);
    const ids = new Set(vs.map((v) => v.id));
    return {
      veiculos: vs,
      lancs: (lancQ.data ?? []).filter((l) => !contrato || (l.veiculo_id && ids.has(l.veiculo_id))),
      extras: (extrasQ.data ?? []).filter((e) => !contrato || (e.veiculo_id && ids.has(e.veiculo_id))),
      // O.S. pelo contrato gravado nela na abertura.
      os: (osQ.data ?? []).filter((o) => !contrato || o.contract_id === contrato),
    };
  }, [veiculos.data, lancQ.data, extrasQ.data, osQ.data, contrato]);

  const linhas = useMemo(() => indicadoresPorVeiculo(meses, filtrado.lancs, filtrado.extras, filtrado.os, filtrado.veiculos), [meses, filtrado]);
  const totais = useMemo(() => totaisPainel(linhas), [linhas]);
  const serie = useMemo(() => seriePorMes(meses, filtrado.lancs, filtrado.extras, filtrado.os, filtrado.veiculos), [meses, filtrado]);
  const totalOs = serie.reduce((s, m) => s + m.total, 0);
  const aConferir = linhas.filter((l) => l.kmAConferir).length;

  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  const carregando = veiculos.isLoading || lancQ.isLoading || osQ.isLoading || extrasQ.isLoading;
  const erro = veiculos.error || lancQ.error || osQ.error || extrasQ.error;

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <CabecalhoModulo titulo="Painel de manutenção e custos" descricao={<>Desempenho (tempo parado, tempo em cada etapa, disponibilidade, MTTR, MTBF), custos (O.S. por mês, custo por km, litros por km, custo por veículo) e descontos e fretes aprovados nas compras.</>} />

      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="pm-ini">De</Label><Input id="pm-ini" type="month" value={ini} max={fim} onChange={(e) => setIni(e.target.value || ini)} /></div>
        <div className="space-y-1"><Label htmlFor="pm-fim">Até</Label><Input id="pm-fim" type="month" value={fim} max={mesAtual()} onChange={(e) => setFim(e.target.value || fim)} /></div>
        <div className="space-y-1"><Label htmlFor="pm-ct">Contrato</Label>
          <NativeSelect id="pm-ct" className={sel} value={contrato} onChange={(e) => setContrato(e.target.value)}>
            <option value="">Todos os contratos</option>
            {(contratos.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</option>)}
          </NativeSelect>
        </div>
      </Card>

      <VeiculosParados />

      <Tabs defaultValue="desempenho" className="space-y-4">
        <TabsList>
          <TabsTrigger value="desempenho">Desempenho e tempos</TabsTrigger>
          <TabsTrigger value="custos">Custos</TabsTrigger>
          <TabsTrigger value="compras">Descontos e frete</TabsTrigger>
        </TabsList>
        <TabsContent value="compras">
          {veiculos.error ? <QueryErrorCard error={veiculos.error as Error} /> : veiculos.isLoading
            ? <Card className="p-8 text-center text-sm text-muted-foreground">Carregando indicadores…</Card>
            : <PainelCompras inicio={inicio} termino={termino} contrato={contrato} veiculos={veiculos.data ?? []} />}
        </TabsContent>
        <TabsContent value="desempenho">
          {veiculos.error ? <QueryErrorCard error={veiculos.error as Error} /> : veiculos.isLoading
            ? <Card className="p-8 text-center text-sm text-muted-foreground">Carregando indicadores…</Card>
            : <PainelDesempenho inicio={inicio} termino={termino} contrato={contrato} veiculos={veiculos.data ?? []} />}
        </TabsContent>
        <TabsContent value="custos" className="space-y-4 sm:space-y-6">
      <p className="text-xs text-muted-foreground">Custo = combustível + pneus + alinhamento.</p>
      {erro && <QueryErrorCard error={erro as Error} />}
      {carregando ? <Card className="p-8 text-center text-sm text-muted-foreground">Carregando indicadores…</Card> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={ClipboardList} titulo="O.S. por mês (média)" valor={nf(meses.length ? totalOs / meses.length : null, 1)} detalhe={`${nf(totalOs)} O.S. no período`} />
            <Kpi icon={Gauge} titulo="Custo médio por km" valor={brl(totais.custoMedioKm)} detalhe={`${nf(totais.km)} km rodados`} />
            <Kpi icon={Droplets} titulo="Litros por quilômetro" valor={nf(totais.litrosKm, 3)} detalhe={totais.litrosKm ? `${nf(1 / totais.litrosKm, 2)} km por litro` : "sem km suficiente"} />
            <Kpi icon={Truck} titulo="Custo por veículo" valor={brl(totais.custoPorVeiculo)} detalhe={`${nf(totais.veiculos)} veículos · total ${brl(totais.custo, 0)}`} />
          </div>
          {aConferir > 0 && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><AlertTriangle className="h-3.5 w-3.5 text-warning-foreground" />
              {aConferir} veículo(s) com hodômetro fora da realidade em algum mês: esses meses ficam fora do custo por km e dos litros por km.{" "}
              <Link to="/inconsistencias" className="text-primary underline">Ver inconsistências</Link></p>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 font-display text-lg font-semibold">Quantas O.S. preventivas e corretivas são abertas por mês? (O.S.)</h2>
              <div className="h-60">
                <ChartScroller count={serie.length} perItem={56} mobileHeight={216} className="h-full"><ResponsiveContainer width="100%" height="100%">
                  <BarChart data={serie.map((m) => ({ mes: rotuloMes(m.mes), Preventiva: m.preventiva, Corretiva: m.corretiva }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="mes" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip /><Legend />
                    <Bar dataKey="Preventiva" stackId="os" fill="var(--primary)" />
                    <Bar dataKey="Corretiva" stackId="os" fill="var(--warning)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer></ChartScroller>
              </div>
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 font-display text-lg font-semibold">Quanto a frota gasta por km, em R$ e em litros?</h2>
              <div className="h-60">
                <ChartScroller count={serie.length} perItem={56} mobileHeight={216} className="h-full"><ResponsiveContainer width="100%" height="100%">
                  <LineChart data={serie.map((m) => ({ mes: rotuloMes(m.mes), "R$/km": m.custoMedioKm ? Number(m.custoMedioKm.toFixed(2)) : null, "L/km": m.litrosKm ? Number(m.litrosKm.toFixed(3)) : null }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="mes" fontSize={11} />
                    <YAxis yAxisId="r" fontSize={11} domain={[0, "auto"]} label={{ value: "R$/km", angle: -90, position: "insideLeft", fontSize: 10 }} /><YAxis yAxisId="l" orientation="right" fontSize={11} domain={[0, "auto"]} label={{ value: "L/km", angle: 90, position: "insideRight", fontSize: 10 }} />
                    <Tooltip /><Legend />
                    <Line yAxisId="r" type="monotone" dataKey="R$/km" stroke="var(--primary)" strokeWidth={2} connectNulls />
                    <Line yAxisId="l" type="monotone" dataKey="L/km" stroke="var(--success)" strokeWidth={2} connectNulls />
                  </LineChart>
                </ResponsiveContainer></ChartScroller>
              </div>
            </Card>
          </div>

          <Card className="p-4">
            <h2 className="mb-3 font-display text-lg font-semibold">Mês a mês</h2>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">O.S.</TableHead><TableHead className="text-right">Preventivas</TableHead><TableHead className="text-right">Corretivas</TableHead><TableHead className="text-right">Concluídas</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">Km rodados</TableHead><TableHead className="text-right">R$/km</TableHead><TableHead className="text-right">L/km</TableHead></TableRow></TableHeader>
                <TableBody>
                  {serie.map((m) => (
                    <TableRow key={m.mes}><TableCell>{rotuloMes(m.mes)}</TableCell><TableCell className="text-right">{m.total}</TableCell><TableCell className="text-right">{m.preventiva}</TableCell><TableCell className="text-right">{m.corretiva}</TableCell><TableCell className="text-right">{m.concluidas}</TableCell><TableCell className="text-right">{m.custo ? brl(m.custo) : "—"}</TableCell><TableCell className="text-right">{m.km ? nf(m.km) : "—"}</TableCell><TableCell className="text-right">{brl(m.custoMedioKm)}</TableCell><TableCell className="text-right">{nf(m.litrosKm, 3)}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="mb-1 font-display text-lg font-semibold">Custo por veículo</h2>
            <p className="mb-3 text-xs text-muted-foreground">Mais caros primeiro. Pneus e alinhamento contam o custo lançado com NF e OC.</p>
            <div className="max-h-[32rem] overflow-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead className="text-right">O.S.</TableHead><TableHead className="text-right">Combustível</TableHead><TableHead className="text-right">Pneus</TableHead><TableHead className="text-right">Alinhamento</TableHead><TableHead className="text-right">Custo total</TableHead><TableHead className="text-right">Km rodados</TableHead><TableHead className="text-right">R$/km</TableHead><TableHead className="text-right">L/km</TableHead></TableRow></TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.chave}>
                      <TableCell className="font-medium">{l.placa}{l.kmAConferir && <Badge variant="outline" className="ml-2 text-3xs">km a conferir</Badge>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{l.modelo ?? "—"}</TableCell>
                      <TableCell className="text-right">{l.os || "—"}</TableCell>
                      <TableCell className="text-right">{brl(l.combustivel)}</TableCell>
                      <TableCell className="text-right">{l.pneus ? brl(l.pneus) : "—"}</TableCell>
                      <TableCell className="text-right">{l.alinhamento ? brl(l.alinhamento) : "—"}</TableCell>
                      <TableCell className="text-right font-semibold">{brl(l.custo)}</TableCell>
                      <TableCell className="text-right">{nf(l.kmRodado)}</TableCell>
                      <TableCell className="text-right">{brl(l.custoKm)}</TableCell>
                      <TableCell className="text-right">{nf(l.litrosKm, 3)}</TableCell>
                    </TableRow>
                  ))}
                  {!linhas.length && <TableRow><TableCell colSpan={10} className="text-center text-sm text-muted-foreground">Sem custos no período.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </Card>
        </>
      )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Kpi({ icon: Icon, titulo, valor, detalhe }: { icon: typeof Gauge; titulo: string; valor: string; detalhe: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 text-primary" />{titulo}</div>
      <div className="mt-1 font-display text-2xl font-semibold">{valor}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{detalhe}</div>
    </Card>
  );
}
