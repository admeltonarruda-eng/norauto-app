import { createFileRoute, Link } from "@tanstack/react-router";
import { PaginaInterna } from "@/components/PaginaInterna";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { AlertTriangle, Calendar, Search, UserRound, ArrowRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import { PageTabs, MEDICOES_TABS } from "@/components/PageTabs";

export const Route = createFileRoute("/_app/medicoes/andamento")({
  head: () => ({
    meta: [
      { title: "Medições em Andamento · Norauto Gestão" },
      { name: "description", content: "Acompanhe etapas, prazos, responsáveis e pendências das medições ainda não encerradas." },
      { property: "og:title", content: "Medições em Andamento · Norauto Gestão" },
      { property: "og:description", content: "Acompanhe etapas, prazos, responsáveis e pendências das medições ainda não encerradas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AndamentoPage,
  errorComponent: ({ error, reset }) => (
    <RouteError error={error} reset={reset} title="Não foi possível carregar as medições em andamento" />
  ),
  notFoundComponent: () => <RouteNotFound title="Página indisponível" />,
});

type Status =
  | "rascunho"
  | "enviado_fornecedor"
  | "em_validacao_fiscal"
  | "em_rateio_analista"
  | "aprovacao_gestor"
  | "aprovado"
  | "rejeitado";

const STAGE: Record<Status, { label: string; pendente: string; respKey: "fiscal" | "analista" | "gestor" | null; tone: string }> = {
  rascunho: { label: "Rascunho", pendente: "Completar dados e enviar ao fornecedor", respKey: "fiscal", tone: "bg-muted text-muted-foreground" },
  enviado_fornecedor: { label: "Enviada ao Fornecedor", pendente: "Aguardando retorno da contratada", respKey: null, tone: "bg-accent/15 text-primary" },
  em_validacao_fiscal: { label: "Validação Fiscal", pendente: "Fiscal validar itens e glosas", respKey: "fiscal", tone: "bg-warning/20 text-warning-foreground" },
  em_rateio_analista: { label: "Rateio Analista", pendente: "Analista apropriar centros de custo", respKey: "analista", tone: "bg-primary/10 text-primary" },
  aprovacao_gestor: { label: "Aprovação Gestor", pendente: "Gestor aprovar para faturamento", respKey: "gestor", tone: "bg-gold/25 text-gold-foreground" },
  aprovado: { label: "Aprovada", pendente: "Concluída", respKey: null, tone: "bg-success/15 text-success" },
  rejeitado: { label: "Rejeitada", pendente: "Devolvida para correção", respKey: "fiscal", tone: "bg-destructive/10 text-destructive" },
};

type Row = {
  id: string;
  competencia: string;
  status: Status;
  valor_liquido: number | null;
  periodo_fim: string;
  created_at: string;
  updated_at: string;
  contract_id: string;
  contracts: {
    contratada: string;
    numero_contrato: string;
    fiscal: { full_name: string } | null;
    analista: { full_name: string } | null;
    gestor: { full_name: string } | null;
  } | null;
};

const brl = (n: number) =>
  (n || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

const fmtDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("pt-BR");

const deadlineChartConfig = {
  atrasadas: { label: "Atrasadas", color: "var(--color-destructive)" },
  proximas: { label: "Vencem em até 7 dias", color: "var(--color-warning)" },
  noPrazo: { label: "Prazo acima de 7 dias", color: "var(--color-success)" },
} satisfies ChartConfig;

const stageChartConfig = {
  valor: { label: "Valor pendente", color: "var(--color-accent)" },
} satisfies ChartConfig;

function daysBetween(a: Date, b: Date) {
  return Math.floor((b.getTime() - a.getTime()) / 86400000);
}

function AndamentoPage() {
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("todos");
  const [atrasoOnly, setAtrasoOnly] = useState(false);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["meas-andamento"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurements")
        .select(
          "id, competencia, status, valor_liquido, periodo_fim, created_at, updated_at, contract_id, " +
            "contracts(contratada, numero_contrato, " +
            "fiscal:profiles!contracts_fiscal_id_fkey(full_name), " +
            "analista:profiles!contracts_analista_id_fkey(full_name), " +
            "gestor:profiles!contracts_gestor_id_fkey(full_name))"
        )
        .not("status", "in", '("aprovado","rejeitado")')
        .order("periodo_fim", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const today = useMemo(() => new Date(), []);

  const enriched = useMemo(
    () =>
      rows.map((m) => {
        const fim = new Date(m.periodo_fim + "T00:00:00");
        const atrasoDias = daysBetween(fim, today);
        const diasNaEtapa = daysBetween(new Date(m.updated_at), today);
        const c = m.contracts;
        const stage = STAGE[m.status];
        const responsavel =
          (stage.respKey && c?.[stage.respKey]?.full_name) ||
          (stage.respKey ? "Não designado" : "Contratada");
        return { ...m, atrasoDias, diasNaEtapa, responsavel };
      }),
    [rows, today]
  );

  const filtered = useMemo(
    () =>
      enriched.filter((m) => {
        if (atrasoOnly && m.atrasoDias <= 0) return false;
        if (statusFilter !== "todos" && m.status !== statusFilter) return false;
        if (!filter) return true;
        const q = filter.toLowerCase();
        return (
          m.contracts?.contratada?.toLowerCase().includes(q) ||
          m.contracts?.numero_contrato?.includes(q) ||
          m.competencia?.toLowerCase().includes(q) ||
          m.responsavel.toLowerCase().includes(q)
        );
      }),
    [enriched, filter, statusFilter, atrasoOnly]
  );

  const kpis = useMemo(() => {
    const atrasadas = enriched.filter((m) => m.atrasoDias > 0);
    return {
      total: enriched.length,
      atrasadas: atrasadas.length,
      valor: enriched.reduce((s, m) => s + (m.valor_liquido ?? 0), 0),
      maiorAtraso: atrasadas.reduce((mx, m) => Math.max(mx, m.atrasoDias), 0),
    };
  }, [enriched]);

  const deadlineData = useMemo(
    () => [
      {
        name: "Medições",
        atrasadas: filtered.filter((m) => m.atrasoDias > 0).length,
        proximas: filtered.filter((m) => m.atrasoDias <= 0 && m.atrasoDias >= -7).length,
        noPrazo: filtered.filter((m) => m.atrasoDias < -7).length,
      },
    ],
    [filtered]
  );

  const stageData = useMemo(
    () =>
      (["rascunho", "enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor"] as Status[])
        .map((status) => {
          const items = filtered.filter((m) => m.status === status);
          return {
            etapa: STAGE[status].label,
            quantidade: items.length,
            valor: items.reduce((sum, m) => sum + (m.valor_liquido ?? 0), 0),
          };
        })
        .filter((item) => item.quantidade > 0),
    [filtered]
  );

  return (
    <PaginaInterna
      topo={<PageTabs tabs={MEDICOES_TABS} />}
      icone={Calendar}
      titulo="Medições em andamento"
      descricao="Medições abertas, atrasos e valor pendente por contrato."
    >
      <Card className="flex flex-col gap-2 p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px]">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar por contratada, contrato, competência ou responsável…"
            className="pl-8"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <SelectValue placeholder="Etapa" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as etapas</SelectItem>
            {(["rascunho", "enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor"] as Status[]).map((s) => (
              <SelectItem key={s} value={s}>{STAGE[s].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant={atrasoOnly ? "destructive" : "outline"}
          onClick={() => setAtrasoOnly((v) => !v)}
          className={cn(
            "w-full text-xs sm:w-auto",
            atrasoOnly && "bg-destructive/10 text-destructive shadow-none hover:bg-destructive/20"
          )}
          aria-pressed={atrasoOnly}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Só atrasadas
        </Button>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Em andamento" value={String(kpis.total)} />
        <Kpi
          label="Atrasadas"
          value={String(kpis.atrasadas)}
          accent={kpis.atrasadas > 0 ? "text-destructive" : undefined}
        />
        <Kpi label="Valor pendente" value={brl(kpis.valor)} />
        <Kpi
          label="Maior atraso"
          value={kpis.maiorAtraso > 0 ? `${kpis.maiorAtraso}d` : "—"}
          accent={kpis.maiorAtraso > 0 ? "text-attention" : undefined}
        />
      </div>

      {!isLoading && filtered.length > 0 && (
        <section className="grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" aria-label="Gráficos das medições em andamento">
          <Card className="min-w-0 p-4">
            <div className="mb-3">
              <h2 className="text-base font-semibold text-foreground">Quantas medições estão dentro do prazo? (medições)</h2>
              <p className="text-xs text-muted-foreground">Quantidade conforme os filtros selecionados</p>
            </div>
            <ChartContainer config={deadlineChartConfig} className="h-[220px] w-full aspect-auto">
              <BarChart data={deadlineData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="atrasadas" fill="var(--color-atrasadas)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="proximas" fill="var(--color-proximas)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="noPrazo" fill="var(--color-noPrazo)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ChartContainer>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-3xs text-muted-foreground">
              <span><strong className="block text-sm text-destructive">{deadlineData[0].atrasadas}</strong>Atrasadas</span>
              <span><strong className="block text-sm text-warning-foreground">{deadlineData[0].proximas}</strong>Até 7 dias</span>
              <span><strong className="block text-sm text-success">{deadlineData[0].noPrazo}</strong>No prazo</span>
            </div>
          </Card>

          <Card className="min-w-0 p-4">
            <div className="mb-3">
              <h2 className="text-base font-semibold text-foreground">Quanto valor está parado em cada etapa? (R$)</h2>
              <p className="text-xs text-muted-foreground">Total financeiro e número de medições em cada fase</p>
            </div>
            <ChartContainer config={stageChartConfig} className="h-[260px] w-full aspect-auto">
              <BarChart data={stageData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} />
                <XAxis
                  type="number"
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => `${Math.round(Number(value) / 1000)} mil`}
                />
                <YAxis
                  dataKey="etapa"
                  type="category"
                  width={112}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10 }}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      formatter={(value, _name, item) => (
                        <div className="flex min-w-[12rem] items-center justify-between gap-4">
                          <span className="text-muted-foreground">{item.payload.quantidade} medição(ões)</span>
                          <span className="font-mono font-medium tabular-nums text-foreground">{brl(Number(value))}</span>
                        </div>
                      )}
                    />
                  }
                />
                <Bar dataKey="valor" fill="var(--color-valor)" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ChartContainer>
          </Card>
        </section>
      )}

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Carregando medições…</Card>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Nenhuma medição em andamento com esses filtros. Tudo fechado!
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((m) => {
            const stage = STAGE[m.status];
            const atrasada = m.atrasoDias > 0;
            return (
              <Link
                key={m.id}
                to="/medicoes/$id"
                params={{ id: m.id }}
                className="block"
              >
                <Card
                  className={cn(
                    "grid grid-cols-1 gap-3 p-4 transition-shadow hover:shadow-md sm:grid-cols-[1fr_auto] sm:items-center",
                    atrasada && "border-l-4 border-l-destructive"
                  )}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {m.contracts?.contratada ?? "—"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Contrato {m.contracts?.numero_contrato ?? "—"} · {m.competencia}
                      </span>
                      <Badge className={cn("border-0 text-3xs uppercase tracking-wide", stage.tone)}>
                        {stage.label}
                      </Badge>
                      {atrasada && (
                        <Badge variant="destructive" className="text-3xs uppercase tracking-wide">
                          {m.atrasoDias}d de atraso
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Prazo: {fmtDate(m.periodo_fim)}
                        {!atrasada && ` (em ${-m.atrasoDias}d)`}
                      </span>
                      <span className="flex items-center gap-1">
                        <UserRound className="h-3.5 w-3.5" />
                        Responsável: <span className="font-medium text-foreground/80">{m.responsavel}</span>
                      </span>
                      <span>Há {m.diasNaEtapa}d nesta etapa</span>
                    </div>
                    <div className="text-xs text-foreground/70">
                      O que falta: <span className="font-medium">{stage.pendente}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-center">
                    <span className="font-display text-base font-semibold tabular-nums text-foreground">
                      {brl(m.valor_liquido ?? 0)}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-medium text-primary">
                      Abrir <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </PaginaInterna>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="text-3xs font-semibold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={cn("mt-1 font-display text-xl font-bold tabular-nums sm:text-2xl", accent)}>{value}</div>
    </Card>
  );
}
