import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { InicioPessoal } from "@/components/InicioPessoal";
import { useEffect } from "react";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileText, ClipboardCheck, TrendingUp, AlertTriangle, GitMerge, Wallet, ArrowRight } from "lucide-react";
import { Delta } from "@/lib/format";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, Legend } from "recharts";
import { ChartScroller } from "@/components/ChartScroller";
import { round3 } from "@/lib/round";
import { isEmAprovacao } from "@/lib/measurement-finance";
import { PageTabs, PAINEIS_TABS } from "@/components/PageTabs";
import { VisaoGeralSistema } from "@/components/VisaoGeralSistema";
import { AlertaRobos } from "@/components/SaudeRobos";
import { BmEntreguesMes } from "@/components/medicoes/BmEntreguesMes";
import { CustoMotoristaPainel } from "@/components/frota/CustoMotoristaPainel";
import { CustoVeiculoPainel } from "@/components/frota/CustoVeiculoPainel";

export const Route = createFileRoute("/_app/dashboard")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Dashboard geral | Gestão Norauto" },
      { name: "description", content: "Indicadores de todos os módulos: contratos, medições, faturamento, frota, manutenção, SGG e escalas." },
      { property: "og:title", content: "Dashboard geral | Gestão Norauto" },
      { property: "og:description", content: "Indicadores de todos os módulos: contratos, medições, faturamento, frota, manutenção, SGG e escalas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmt3 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 });
const TOL = 1; // tolerância de R$ 1,00 para diferenças de arredondamento de 3 casas

type MeasurementChartRow = {
  competencia?: string | null;
  periodo_inicio?: string | null;
  valor_bruto?: number | string | null;
  valor_liquido?: number | string | null;
};

type EvolutionPoint = {
  name: string;
  detail: string;
  sortKey: number;
  Bruto: number;
  Líquido: number;
};

const MONTH_LABELS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTH_ALIASES: Record<string, number> = {
  jan: 0, janeiro: 0, fev: 1, fevereiro: 1, mar: 2, marco: 2, abr: 3, abril: 3,
  mai: 4, maio: 4, jun: 5, junho: 5, jul: 6, julho: 6, ago: 7, agosto: 7,
  set: 8, setembro: 8, out: 9, outubro: 9, nov: 10, novembro: 10, dez: 11, dezembro: 11,
};

function getMeasurementPeriod(measurement: MeasurementChartRow): { year: number; month: number } | null {
  const iso = measurement.periodo_inicio?.match(/^(\d{4})-(\d{2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]) - 1;
    if (Number.isInteger(year) && month >= 0 && month <= 11) return { year, month };
  }

  const normalized = (measurement.competencia ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const yearMatch = normalized.match(/(?:19|20)\d{2}/);
  const compactYear = normalized.match(/(?:^|\D)(\d{2})(?:\D|$)/);
  const year = yearMatch ? Number(yearMatch[0]) : compactYear ? 2000 + Number(compactYear[1]) : NaN;
  const numericMonth = normalized.match(/(?:^|\D)(0?[1-9]|1[0-2])(?:\D|$)/);
  const monthName = Object.keys(MONTH_ALIASES).find((name) => normalized.includes(name));
  const month = numericMonth ? Number(numericMonth[1]) - 1 : monthName ? MONTH_ALIASES[monthName] : NaN;
  return Number.isInteger(year) && Number.isInteger(month) ? { year, month } : null;
}

function buildEvolutionChart(measurements: MeasurementChartRow[], currentYear: number): EvolutionPoint[] {
  const grouped = new Map<string, EvolutionPoint>();

  measurements.forEach((measurement) => {
    const period = getMeasurementPeriod(measurement);
    if (!period) return;
    const monthly = period.year === currentYear;
    const key = monthly ? `${period.year}-${String(period.month + 1).padStart(2, "0")}` : String(period.year);
    const existing = grouped.get(key) ?? {
      name: monthly ? `${MONTH_LABELS[period.month]}/${String(period.year).slice(-2)}` : String(period.year),
      detail: monthly ? `Mês de ${MONTH_LABELS[period.month]}/${period.year}` : `Total do ano de ${period.year}`,
      sortKey: monthly ? period.year * 100 + period.month + 1 : period.year * 100,
      Bruto: 0,
      Líquido: 0,
    };
    existing.Bruto = round3(existing.Bruto + round3(Number(measurement.valor_bruto ?? 0)));
    existing.Líquido = round3(existing.Líquido + round3(Number(measurement.valor_liquido ?? 0)));
    grouped.set(key, existing);
  });

  return Array.from(grouped.values()).sort((a, b) => a.sortKey - b.sortKey);
}

function compactCurrency(value: number) {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (absolute >= 1_000) return `R$ ${(value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return `R$ ${value.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

function Page() {
  const [contractFilter, setContractFilter] = useState<string>("all");
  const queryClient = useQueryClient();

  // Se o usuário voltou ao app via bfcache/voltar do navegador, revalida os
  // dados em background (sem recarregar a página inteira).
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard-sinergia"] });
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [queryClient]);




  const { data, isPending: dashboardPending, error: dashboardError } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      // Paginação manual: Supabase limita 1000 por requisição. Garante que TODOS
      // os contratos / medições / itens entrem nos indicadores agregados.
      const fetchAll = async <T,>(build: (from: number, to: number) => any): Promise<T[]> => {
        const PAGE = 1000;
        let from = 0;
        const out: T[] = [];
        while (true) {
          const { data, error } = await build(from, from + PAGE - 1);
          if (error) throw error;
          const rows = (data ?? []) as T[];
          out.push(...rows);
          if (rows.length < PAGE) break;
          from += PAGE;
        }
        return out;
      };

      const [contracts, measurements, qqp] = await Promise.all([
        fetchAll<any>((f, t) => supabase.from("contracts").select("id,status,numero_contrato,contratada").range(f, t)),
        fetchAll<any>((f, t) => supabase.from("measurements").select("id,contract_id,competencia,periodo_inicio,valor_bruto,valor_liquido,valor_glosa,valor_glosa_sla,status,contracts(contratada)").order("periodo_inicio", { ascending: true }).range(f, t)),
        fetchAll<any>((f, t) => supabase.from("qqp_items").select("contract_id,quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").range(f, t)),
      ]);
      return { contracts, measurements, qqp };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // Sinergia: agregada no banco (1 chamada) em vez de baixar milhares de linhas.
  const { data: sinergia } = useQuery({
    queryKey: ["dashboard-sinergia"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("dashboard_sinergia");
      if (error) throw error;
      const pick = (k: string) => {
        const out = new Map<string, number>();
        (data ?? []).forEach((r: any) => out.set(r.measurement_id, Number(r[k] ?? 0)));
        return out;
      };
      return {
        itens: pick("itens"),
        glosa: pick("glosa"),
        rateio: pick("rateio"),
        corridas: pick("corridas"),
        despesas: pick("despesas"),
      };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });


  const allContracts = (data?.contracts ?? []) as any[];
  const allMeasurements = (data?.measurements ?? []) as any[];
  const allQqp = (data?.qqp ?? []) as any[];

  const measurements = useMemo(
    () => contractFilter === "all" ? allMeasurements : allMeasurements.filter((m) => m.contract_id === contractFilter),
    [allMeasurements, contractFilter],
  );
  const contracts = useMemo(
    () => contractFilter === "all" ? allContracts : allContracts.filter((c) => c.id === contractFilter),
    [allContracts, contractFilter],
  );
  const qqp = useMemo(
    () => contractFilter === "all" ? allQqp : allQqp.filter((q) => q.contract_id === contractFilter),
    [allQqp, contractFilter],
  );

  const totalBruto = measurements.reduce((s, m) => s + Number(m.valor_bruto || 0), 0);
  const approvedMeasurements = measurements.filter((m) => m.status === "aprovado");
  const totalLiq = round3(approvedMeasurements.reduce((s, m) => s + round3(Number(m.valor_liquido || 0)), 0));
  const totalGlosa = round3(approvedMeasurements.reduce((s, m) => s + round3(Number(m.valor_glosa || 0) + Number(m.valor_glosa_sla || 0)), 0));
  // Rascunhos são meses provisionados, não pendências de aprovação (regra única em measurement-finance).
  const pendentes = measurements.filter((m) => isEmAprovacao(m.status)).length;
  const pendingValue = round3(measurements.filter((m) => isEmAprovacao(m.status)).reduce((s, m) => s + round3(Number(m.valor_liquido || 0)), 0));

  const valorContratado = qqp.reduce((s, q) => {
    const qtd = Number(q.quantidade_contratada || 0);
    const qtdAd = Number(q.quantidade_aditivo || 0);
    const pu = Number(q.preco_unitario || 0);
    const puAd = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : pu;
    return round3(s + round3(qtd * pu) + round3(qtdAd * puAd));
  }, 0);
  const saldoContratos = round3(valorContratado - totalLiq);

  // Comparações apenas dentro do mesmo contrato: histórico aprovado não é
  // confundido com medições em tramitação nem com meses provisionados sem valor.
  const portfolio = useMemo(() => {
    const byContract = new Map<string, { approved: number; pending: number; pendingEmpty: number; measured: number; glosa: number }>();
    for (const m of measurements) {
      const row = byContract.get(m.contract_id) ?? { approved: 0, pending: 0, pendingEmpty: 0, measured: 0, glosa: 0 };
      const value = round3(Number(m.valor_liquido || 0));
      if (m.status === "aprovado") {
        row.approved = round3(row.approved + value);
        if (value > 0) row.measured++;
        row.glosa = round3(row.glosa + round3(Number(m.valor_glosa || 0) + Number(m.valor_glosa_sla || 0)));
      } else if (isEmAprovacao(m.status)) {
        row.pending = round3(row.pending + value);
        if (value === 0) row.pendingEmpty++;
      } else if (m.status === "rascunho") {
        row.pendingEmpty++;
      }
      byContract.set(m.contract_id, row);
    }
    const contracted = new Map<string, number>();
    for (const q of qqp) {
      const base = round3(Number(q.quantidade_contratada || 0) * Number(q.preco_unitario || 0));
      const additive = round3(Number(q.quantidade_aditivo || 0) * Number(q.preco_unitario_aditivo ?? q.preco_unitario ?? 0));
      contracted.set(q.contract_id, round3((contracted.get(q.contract_id) ?? 0) + base + additive));
    }
    return contracts.map((c) => ({
      ...c,
      ...({ approved: 0, pending: 0, pendingEmpty: 0, measured: 0, glosa: 0, ...byContract.get(c.id) }),
      contracted: contracted.get(c.id) ?? 0,
      name: c.numero_contrato,
    })).sort((a, b) => (b.approved + b.pending) - (a.approved + a.pending));
  }, [contracts, measurements, qqp]);

  const divergencias = sinergia
    ? measurements
        .map((m) => {
          const bm = Number(m.valor_bruto || 0);
          const itens = sinergia.itens.get(m.id) ?? 0;
          const rateio = sinergia.rateio.get(m.id) ?? 0;
          const corridas = sinergia.corridas.get(m.id) ?? 0;
          const despesas = sinergia.despesas.get(m.id) ?? 0;
          const problemas: string[] = [];
          // itens + despesas reembolsáveis devem compor o bruto
          if (itens > 0 && Math.abs(bm - (itens + despesas)) > TOL) {
            problemas.push(`itens (Δ ${fmt(bm - itens - despesas)})`);
          }
          // Rateio (allocations) cobre apenas os itens QQP, NÃO inclui despesas reembolsáveis.
          // Comparar contra (bm - despesas) ou, equivalentemente, contra itens.
          const baseRateio = itens > 0 ? itens : bm - despesas;
          if (rateio > 0 && Math.abs(baseRateio - rateio) > TOL) {
            problemas.push(`rateio (Δ ${fmt(baseRateio - rateio)})`);
          }
          // Corridas só batem com o bruto quando o contrato é 100% corridas (sem itens manuais)
          if (corridas > 0 && itens === 0 && Math.abs(bm - corridas) > TOL) {
            problemas.push(`corridas (Δ ${fmt(bm - corridas)})`);
          }
          if (bm <= 0 && (itens > 0 || rateio > 0 || corridas > 0)) {
            problemas.push("bruto zerado com lançamentos");
          }
          return { m, bm, itens, rateio, corridas, despesas, problemas };
        })
        .filter((x) => x.problemas.length > 0)
    : [];

  const currentYear = new Date().getFullYear();
  const chart = useMemo(() => buildEvolutionChart(approvedMeasurements, currentYear), [measurements, currentYear]);
  const annualPeriods = chart.filter((point) => point.name.length === 4).length;
  const monthlyPeriods = chart.length - annualPeriods;

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <PageTabs tabs={PAINEIS_TABS} />
      <InicioPessoal />
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:flex-wrap sm:justify-between sm:gap-4">
        <CabecalhoModulo titulo="Dashboard" descricao={<>Visão geral de todos os módulos, medições e contratos</>} />
        <div className="col-span-2 flex flex-col gap-1 sm:col-span-1 sm:flex-row sm:items-center sm:gap-2">
          <label className="text-3xs font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">Contrato</label>
          <Select value={contractFilter} onValueChange={setContractFilter}>
            <SelectTrigger className="w-full sm:w-[280px] lg:w-[320px]"><SelectValue placeholder="Todos os contratos" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os contratos</SelectItem>
              {allContracts.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.numero_contrato} — {c.contratada}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>
      <VisaoGeralSistema />
      {dashboardPending && <p className="text-sm text-muted-foreground" role="status">Carregando indicadores…</p>}
      {dashboardError && <p className="text-sm text-destructive" role="alert">Não foi possível carregar os indicadores. Tente atualizar a página.</p>}
      {data && <>
      {(() => {
        const byComp = new Map<string, { liq: number; glosa: number }>();
        approvedMeasurements.forEach((m) => {
          const k = m.competencia ?? "";
          const cur = byComp.get(k) ?? { liq: 0, glosa: 0 };
          cur.liq += Number(m.valor_liquido || 0);
          cur.glosa += Number(m.valor_glosa || 0) + Number(m.valor_glosa_sla || 0);
          byComp.set(k, cur);
        });
        const sorted = Array.from(byComp.keys()).sort();
        const lastKey = sorted.at(-1);
        const prevKey = sorted.at(-2);
        const last = lastKey ? byComp.get(lastKey) ?? null : null;
        const prev = prevKey ? byComp.get(prevKey) ?? null : null;
        const liqDelta = last && prev ? <Delta value={last.liq} base={prev.liq} /> : null;
        const glosaDelta = last && prev ? <Delta value={last.glosa} base={prev.glosa} invert /> : null;
        return (
          <div className="grid gap-3 sm:gap-4 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Stat icon={FileText} label={contractFilter === "all" ? "Contratos ativos" : "Contrato"} value={String(contractFilter === "all" ? contracts.filter((c) => (c.status ?? "ativo") === "ativo").length : contracts.length)} />
            <Stat icon={Wallet} label="Saldo após aprovações" value={fmt(saldoContratos)} />
            <Stat icon={ClipboardCheck} label="Medições pendentes" value={String(pendentes)} accent />
            <Stat icon={TrendingUp} label="Aprovado (líquido)" value={fmt(totalLiq)} delta={liqDelta} />
            <Stat icon={AlertTriangle} label="Glosas aprovadas" value={fmt(totalGlosa)} delta={glosaDelta} />
          </div>
        );
      })()}

      <section className="space-y-4 border-t border-border pt-5" aria-labelledby="portfolio-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="portfolio-heading" className="font-display text-lg font-semibold">Como está cada contrato no mês? (R$)</h2>
            <p className="text-sm text-muted-foreground">Valores aprovados e em tramitação, separados dos meses ainda sem lançamento.</p>
          </div>
          <Link to="/medicoes/andamento" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Ver pendências <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {portfolio.some((c) => c.approved > 0 || c.pending > 0) && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 bg-primary" />Aprovado</span><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 bg-warning" />Em tramitação</span></div>
            <div style={{ height: Math.max(210, portfolio.length * 45) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={portfolio} layout="vertical" margin={{ top: 0, right: 14, left: 0, bottom: 0 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis type="number" tickFormatter={compactCurrency} fontSize={10} />
                  <YAxis type="category" dataKey="name" width={100} fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(value: number, name: string) => [fmt(Number(value)), name]} contentStyle={{ background: "var(--background)", borderColor: "var(--border)", borderRadius: 6 }} />
                  <Bar dataKey="approved" name="Aprovado" stackId="execution" fill="var(--primary)" maxBarSize={23} />
                  <Bar dataKey="pending" name="Em tramitação" stackId="execution" fill="var(--warning)" maxBarSize={23} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {portfolio.map((c) => (
            <Link key={c.id} to="/contratos/$id" params={{ id: c.id }} className="flex min-w-0 items-center justify-between gap-2 border-b border-border py-2 text-sm hover:text-primary">
              <span className="min-w-0"><span className="block font-semibold">{c.numero_contrato} · {c.contratada}</span><span className="text-xs text-muted-foreground">{c.measured} {c.measured === 1 ? "medição aprovada" : "medições aprovadas"} · {c.pendingEmpty} {c.pendingEmpty === 1 ? "mês sem valor" : "meses sem valor"}{c.contracted > 0 ? ` · ${Math.round(c.approved / c.contracted * 100)}% do contratado aprovado` : " · sem base contratada"}</span></span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          ))}
        </div>
        {pendingValue > 0 && <p className="text-xs text-muted-foreground">Em tramitação na seleção: {fmt(pendingValue)}. Ainda não deduzido do saldo aprovado.</p>}
      </section>

      <AlertaRobos />
      <BmEntreguesMes />
      <CustoVeiculoPainel />
      <CustoMotoristaPainel />

      {/* Painel de Sinergia */}
      <Card className={`border-l-4 p-4 sm:p-6 ${divergencias.length > 0 ? "border-l-destructive" : "border-l-success"}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <GitMerge className="h-5 w-5 shrink-0 text-primary" />
            <h2 className="truncate font-display text-base font-semibold sm:text-lg">Sinergia entre módulos</h2>
          </div>
          <span className={`rounded-md px-2 py-1 text-2xs font-semibold sm:text-xs ${divergencias.length === 0 ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
            {!sinergia ? "Conferência indisponível" : divergencias.length === 0 ? "Tudo conciliado" : `${divergencias.length} medição(ões) com divergência`}
          </span>
        </div>

        <p className="mb-3 text-xs text-muted-foreground">
          Confronta o valor da BM com a soma dos itens, do rateio por centro de custo e das corridas importadas.
          Use o botão <b>Recalcular sinergia</b> em Medições para refazer os totais.
        </p>
        {!sinergia ? (
          <p className="text-sm text-muted-foreground">A conferência entre módulos ainda não está disponível.</p>
        ) : divergencias.length === 0 ? (
          <div className="rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">
            Todas as medições estão alinhadas com seus itens, rateios e corridas.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-md border">
            {/* table-scroll: scroll horizontal isolado em mobile, 1ª col fica sticky via .col-sticky */}
            <div className="table-scroll">
            <table className="w-full text-sm">

              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fornecedor</th>
                  <th className="px-3 py-2 text-left">Compet.</th>
                  <th className="px-3 py-2 text-right">BM</th>
                  <th className="px-3 py-2 text-right">Itens</th>
                  <th className="px-3 py-2 text-right">Rateio</th>
                  <th className="px-3 py-2 text-right">Corridas</th>
                  <th className="px-3 py-2 text-left">Divergência</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {divergencias.slice(0, 30).map(({ m, bm, itens, rateio, corridas, problemas }) => (
                  <tr key={m.id} className="border-b">
                    <td className="px-3 py-2 text-xs">{m.contracts?.contratada ?? "—"}</td>
                    <td className="px-3 py-2 text-xs font-medium">{m.competencia}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(bm)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(itens)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(rateio)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(corridas)}</td>
                    <td className="px-3 py-2 text-xs text-destructive">{problemas.join(" · ")}</td>
                    <td className="px-3 py-2 text-right">
                      <Link to="/medicoes/$id" params={{ id: m.id }} className="text-xs text-primary hover:underline">Abrir →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {divergencias.length > 30 && (
              <div className="border-t bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                …e mais {divergencias.length - 30} medição(ões).
              </div>
            )}
          </div>

        )}
      </Card>

      <Card className="p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold sm:text-lg">Como o valor medido evoluiu? (R$)</h2>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
               Apenas medições aprovadas: {currentYear} detalhado por mês; demais anos consolidados.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-3xs font-medium uppercase text-muted-foreground sm:text-xs">
            {annualPeriods > 0 && <span className="rounded-md border bg-muted/40 px-2 py-1">{annualPeriods} {annualPeriods === 1 ? "ano consolidado" : "anos consolidados"}</span>}
            {monthlyPeriods > 0 && <span className="rounded-md border bg-accent/10 px-2 py-1 text-primary">{monthlyPeriods} {monthlyPeriods === 1 ? "mês detalhado" : "meses detalhados"}</span>}
          </div>
        </div>
         {chart.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">Ainda não há medições aprovadas com valores para esta seleção.</p> : <ChartScroller count={chart.length} perItem={76} mobileHeight={320} height={320}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} fontSize={11} dy={6} />
              <YAxis axisLine={false} tickLine={false} fontSize={11} tickFormatter={compactCurrency} width={72} />
              <Tooltip
                cursor={{ fill: "var(--muted)" }}
                labelFormatter={(_, payload) => payload?.[0]?.payload?.detail ?? ""}
                formatter={(value: number, name: string) => [fmt3(value), name]}
                contentStyle={{ background: "var(--background)", borderColor: "var(--border)", borderRadius: 6 }}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
              <Bar dataKey="Bruto" fill="var(--primary)" radius={[3, 3, 0, 0]} maxBarSize={34} />
              <Bar dataKey="Líquido" fill="var(--color-chart-2)" radius={[3, 3, 0, 0]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
         </ChartScroller>}
      </Card>
      <Card className="p-4 sm:p-6">
        <h2 className="mb-4 font-display text-base font-semibold sm:text-lg">Resumo</h2>
        <dl className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
          <div className="@container min-w-0"><dt className="text-3xs uppercase text-muted-foreground sm:text-xs">Valor contratado</dt><dd className="break-words font-display text-sm tabular-nums sm:text-lg">{fmt(valorContratado)}</dd></div>
          <div className="@container min-w-0"><dt className="text-3xs uppercase text-muted-foreground sm:text-xs">Total bruto</dt><dd className="break-words font-display text-sm tabular-nums sm:text-lg">{fmt(totalBruto)}</dd></div>
          <div className="@container min-w-0"><dt className="text-3xs uppercase text-muted-foreground sm:text-xs">Total líquido aprovado</dt><dd className="break-words font-display text-sm tabular-nums text-success sm:text-lg">{fmt(totalLiq)}</dd></div>
          <div className="@container min-w-0"><dt className="text-3xs uppercase text-muted-foreground sm:text-xs">Saldo após aprovações</dt><dd className="break-words font-display text-sm tabular-nums text-primary sm:text-lg">{fmt(saldoContratos)}</dd></div>
        </dl>
      </Card>
      </>}
    </div>
  );
}

function Stat({ icon: Icon, label, value, accent, delta }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; accent?: boolean; delta?: React.ReactNode }) {
  return (
    <Card className="@container p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-3xs font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">{label}</div>
          <div
            className={`mt-2 break-words font-display text-sm font-semibold leading-tight tabular-nums sm:text-lg ${accent ? "text-gold" : ""}`}
            title={value}
          >
            {value}
          </div>
          {delta && <div className="mt-1.5 flex flex-wrap items-center gap-1 text-3xs text-muted-foreground sm:text-xs"><span>vs. mês anterior</span>{delta}</div>}
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-primary sm:h-10 sm:w-10"><Icon className="h-4 w-4 sm:h-5 sm:w-5" /></div>
      </div>
    </Card>
  );
}

