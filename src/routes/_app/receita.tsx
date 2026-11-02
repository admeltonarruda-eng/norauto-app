import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Briefcase, CalendarClock, Hourglass, Receipt, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { PanelFilterBar } from "@/components/PanelFilterBar";
import { PageTabs, PAINEIS_TABS } from "@/components/PageTabs";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { brl, brlCompact, EMPRESA_LABEL, fmtData, normEmpresa, UF_NOME, validatePanelFilters, type PanelFilters } from "@/lib/panel-filters";
import { hojeIso } from "@/lib/billing-status";
import { isEmAprovacao } from "@/lib/measurement-finance";
import { ALERTA_LABEL, precisaAtencao, saldoDoContrato, somaAditivos, type SaldoContrato } from "@/lib/contract-balance";
import { receitaContrato, SITUACAO_LABEL, type ReceitaContrato, type SituacaoReceita } from "@/lib/contract-revenue";
import { cn } from "@/lib/utils";

const SITUACOES: SituacaoReceita[] = ["abaixo_ritmo", "no_ritmo", "excedido", "vencido", "indeterminado"];
type Search = PanelFilters & { situacao?: SituacaoReceita };

export const Route = createFileRoute("/_app/receita")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...validatePanelFilters(s),
    situacao: SITUACOES.includes(s.situacao as SituacaoReceita) ? (s.situacao as SituacaoReceita) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Receita por contrato · Gestão de Medições - Norauto" },
      { name: "description", content: "Valor contratual, faturamento acumulado, saldo a faturar e tempo restante de cada contrato." },
      { property: "og:title", content: "Receita por contrato · Norauto" },
      { property: "og:description", content: "Quanto cada contrato vale, quanto já foi faturado e o que falta até o fim do prazo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
  errorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} title="Não foi possível carregar a receita por contrato" />,
  notFoundComponent: () => <RouteNotFound title="Receita por contrato indisponível" />,
});

const TONE: Record<SituacaoReceita, string> = {
  no_ritmo: "bg-success text-success-foreground",
  abaixo_ritmo: "bg-warning text-warning-foreground",
  excedido: "bg-destructive text-destructive-foreground",
  vencido: "bg-muted text-muted-foreground",
  indeterminado: "bg-secondary text-secondary-foreground",
};

type Linha = {
  id: string;
  numero: string;
  cliente: string;
  uf: string | null;
  r: ReceitaContrato;
  medidoNaoFaturado: number;
  saldo: SaldoContrato;
};

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

function falta(r: ReceitaContrato) {
  if (r.diasRestantes == null) return "Indeterminado";
  if (r.diasRestantes < 0) return `Encerrado há ${Math.abs(r.diasRestantes)} dias`;
  if (r.diasRestantes < 60) return `${r.diasRestantes} dias`;
  return `${r.mesesRestantes} meses`;
}

function Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/receita" });
  const hoje = hojeIso();

  const q = useQuery({
    queryKey: ["receita-contratos"],
    queryFn: async () => {
      const [c, f, qqp, bc, m, ad] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,uf,empresa_norauto,status,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado,vigencia_meses"),
        supabase.from("billing_fronts").select("id,contract_id,empresa_norauto,responsavel,valor_contratual,valor_mensal_medio,ativo"),
        supabase.from("qqp_items").select("contract_id,quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").limit(10000),
        supabase.from("billing_cycles").select("contract_id,front_id,nf_emitida_em,valor_faturado,measurement_id").limit(10000),
        supabase.from("measurements").select("id,contract_id,status,valor_liquido,valor_bruto").limit(10000),
        supabase.from("contract_amendments").select("contract_id,valor_acrescimo"),
      ]);
      const e = c.error ?? f.error ?? qqp.error ?? bc.error ?? m.error ?? ad.error;
      if (e) throw e;
      return { contracts: c.data ?? [], fronts: f.data ?? [], qqp: qqp.data ?? [], cycles: bc.data ?? [], meds: m.data ?? [], aditivos: ad.data ?? [] };
    },
  });

  const d = q.data;
  const view = useMemo(() => {
    if (!d) return null;
    const frontsAtivas = d.fronts.filter((f) => f.ativo);
    const frontsBy = new Map<string, typeof frontsAtivas>();
    frontsAtivas.forEach((f) => frontsBy.set(f.contract_id, [...(frontsBy.get(f.contract_id) ?? []), f]));
    const frontOk = (f: (typeof frontsAtivas)[number]) =>
      (!search.empresa || normEmpresa(f.empresa_norauto) === search.empresa) && (!search.responsavel || (f.responsavel ?? "") === search.responsavel);

    const qqpBy = new Map<string, number>();
    d.qqp.forEach((r) => {
      const v = Number(r.quantidade_contratada || 0) * Number(r.preco_unitario || 0) + Number(r.quantidade_aditivo || 0) * Number(r.preco_unitario_aditivo ?? r.preco_unitario ?? 0);
      qqpBy.set(r.contract_id, (qqpBy.get(r.contract_id) ?? 0) + v);
    });
    const medById = new Map(d.meds.map((x) => [x.id, x]));
    const ciclosBy = new Map<string, typeof d.cycles>();
    d.cycles.forEach((cy) => ciclosBy.set(cy.contract_id, [...(ciclosBy.get(cy.contract_id) ?? []), cy]));
    const medsBy = new Map<string, typeof d.meds>();
    d.meds.forEach((x) => medsBy.set(x.contract_id, [...(medsBy.get(x.contract_id) ?? []), x]));

    const linhas: Linha[] = d.contracts
      .filter((c) => {
        if (search.uf && c.uf !== search.uf) return false;
        if (search.cliente && c.contratada !== search.cliente) return false;
        if (search.empresa || search.responsavel) {
          const fs = frontsBy.get(c.id) ?? [];
          if (fs.length) return fs.some(frontOk);
          return !search.responsavel && normEmpresa(c.empresa_norauto) === search.empresa;
        }
        return true;
      })
      .map((c) => {
        const mensalRef = (frontsBy.get(c.id) ?? []).reduce((s, f) => s + (Number(f.valor_mensal_medio ?? f.valor_contratual ?? 0) || 0), 0);
        const ciclos = (ciclosBy.get(c.id) ?? []).map((cy) => ({
          nf_emitida_em: cy.nf_emitida_em,
          valor_faturado: cy.valor_faturado,
          valor_medicao: cy.measurement_id ? medById.get(cy.measurement_id)?.valor_liquido ?? null : null,
        }));
        const aditivosValor = somaAditivos(d.aditivos.filter((a) => a.contract_id === c.id));
        const r = receitaContrato({ contrato: c, qqpTotal: qqpBy.get(c.id) ?? 0, mensalRef, ciclos, hoje, aditivosValor });
        const ms = medsBy.get(c.id) ?? [];
        const soma = (fn: (x: (typeof ms)[number]) => boolean, k: "valor_liquido" | "valor_bruto" = "valor_liquido") => ms.filter(fn).reduce((acc, x) => acc + (Number(x[k]) || 0), 0);
        const saldo = saldoDoContrato({
          contratadoBase: r.contratado - aditivosValor, aditivosValor,
          aprovadoLiquido: soma((x) => x.status === "aprovado"), emAprovacaoLiquido: soma((x) => isEmAprovacao(x.status)),
          provisionado: soma((x) => x.status === "rascunho", "valor_bruto"), faturado: r.faturado, mensalRef, fimPrazo: r.fimPrazo, hoje,
        });
        const faturadasIds = new Set((ciclosBy.get(c.id) ?? []).filter((cy) => cy.nf_emitida_em && cy.measurement_id).map((cy) => cy.measurement_id));
        const medidoNaoFaturado = (medsBy.get(c.id) ?? [])
          .filter((x) => (x.status === "aprovado" || isEmAprovacao(x.status)) && !faturadasIds.has(x.id))
          .reduce((s, x) => s + (Number(x.valor_liquido) || 0), 0);
        return { id: c.id, numero: c.numero_contrato, cliente: c.contratada, uf: c.uf, r, medidoNaoFaturado, saldo };
      });

    const filtradas = linhas
      .filter((l) => !search.situacao || l.r.situacao === search.situacao)
      .sort((a, b) => b.r.saldo - a.r.saldo);

    const soma = (k: (l: Linha) => number) => filtradas.reduce((s, l) => s + k(l), 0);
    const contratado = soma((l) => l.r.contratado);
    const faturado = soma((l) => l.r.faturado);
    const contagem = new Map<SituacaoReceita, number>();
    linhas.forEach((l) => contagem.set(l.r.situacao, (contagem.get(l.r.situacao) ?? 0) + 1));

    const chart = filtradas
      .filter((l) => l.r.contratado > 0)
      .slice(0, 15)
      .map((l) => ({ nome: l.cliente.length > 24 ? `${l.cliente.slice(0, 24)}…` : l.cliente, cliente: l.cliente, faturado: Math.round(l.r.faturado), medido: Math.round(Math.min(l.medidoNaoFaturado, l.r.saldo)), saldo: Math.round(Math.max(0, l.r.saldo - l.medidoNaoFaturado)) }));

    return {
      linhas: filtradas,
      contagem,
      contratado,
      faturado,
      saldo: soma((l) => l.r.saldo),
      medidoNaoFaturado: soma((l) => l.medidoNaoFaturado),
      ritmo: soma((l) => l.r.ritmoNecessario ?? 0),
      abaixo: filtradas.filter((l) => l.r.situacao === "abaixo_ritmo").length,
      saldoAlerta: filtradas.filter((l) => precisaAtencao(l.saldo.alerta)).length,
      saldoFisico: soma((l) => l.saldo.saldoFisico),
      semNf: d.cycles.filter((cy) => cy.nf_emitida_em && cy.valor_faturado == null && !cy.measurement_id).length,
      chart,
    };
  }, [d, search.uf, search.cliente, search.empresa, search.responsavel, search.situacao, hoje]);

  const setFilters = (f: PanelFilters) => navigate({ search: { ...f, situacao: search.situacao } });
  const setSituacao = (s?: SituacaoReceita) => navigate({ search: (prev) => ({ ...prev, situacao: prev.situacao === s ? undefined : s }) });
  const opts = (vals: (string | null | undefined)[], label?: (v: string) => string) =>
    Array.from(new Set(vals.filter(Boolean) as string[])).sort().map((v) => ({ value: v, label: label ? label(v) : v }));

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <PageTabs tabs={PAINEIS_TABS} />
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">Receita por contrato</h1>
        <p className="text-xs text-muted-foreground sm:text-sm">Valor contratual, faturamento acumulado e o que falta faturar até o fim do prazo</p>
      </div>

      {d && (
        <PanelFilterBar
          value={search}
          onChange={setFilters}
          ufs={opts(d.contracts.map((c) => c.uf), (v) => UF_NOME[v] ?? v)}
          empresas={opts(d.fronts.map((f) => normEmpresa(f.empresa_norauto)), (v) => EMPRESA_LABEL[v] ?? v)}
          responsaveis={opts(d.fronts.map((f) => f.responsavel))}
          clientes={opts(d.contracts.map((c) => c.contratada))}
        />
      )}

      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      {q.isLoading && <Card className="p-12 text-center text-muted-foreground">Carregando receita…</Card>}

      {view && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Kpi icon={Briefcase} label="Valor contratual" value={brlCompact(view.contratado)} hint={`${view.linhas.length} contrato(s)`} />
            <Kpi icon={Receipt} label="Faturado acumulado" value={brlCompact(view.faturado)} hint={`${pct(view.contratado ? view.faturado / view.contratado : null)} do contratado`} tone="text-success" />
            <Kpi icon={Wallet} label="Saldo físico × financeiro" value={brlCompact(view.saldoFisico)} hint={`medido aprovado · ${brlCompact(view.saldo)} a faturar`} />
            <Kpi icon={CalendarClock} label="Ritmo necessário" value={brlCompact(view.ritmo)} hint="por mês, para faturar o saldo no prazo" />
            <Kpi icon={AlertTriangle} label="Alertas" value={String(view.saldoAlerta)} hint={`saldo não cobre o prazo · ${view.abaixo} abaixo do prazo no faturamento`} tone="text-warning-foreground" />
          </div>

          {view.faturado === 0 && (
            <Card className="flex gap-3 border-warning/60 bg-warning/10 p-4 text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                Ainda não há valor faturado registrado. O faturado vem das notas emitidas em <Link to="/faturamento" className="font-medium text-primary hover:underline">Faturamento</Link>: preencha o valor da NF ou vincule a medição aprovada ao mês.
                {view.semNf > 0 && ` Há ${view.semNf} nota(s) emitida(s) sem valor informado.`}
              </p>
            </Card>
          )}

          <div className="flex flex-wrap gap-2">
            {SITUACOES.filter((s) => view.contagem.get(s)).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSituacao(s)}
                aria-pressed={search.situacao === s}
                className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", search.situacao === s ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}
              >
                {SITUACAO_LABEL[s]} · {view.contagem.get(s)}
              </button>
            ))}
          </div>

          {view.chart.length > 0 && (
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Consumo do valor contratual</h2>
              <p className="text-xs text-muted-foreground">Os 15 maiores saldos: faturado, já medido sem NF e o que ainda falta</p>
              <div className="mt-2" style={{ height: Math.max(220, view.chart.length * 30 + 60) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={view.chart} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="nome" width={170} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number, n: string) => [brl(v), n]} labelFormatter={(_, p) => p?.[0]?.payload?.cliente ?? ""} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="faturado" name="Faturado" stackId="a" fill="var(--success)" />
                    <Bar dataKey="medido" name="Medido sem NF" stackId="a" fill="var(--warning)" />
                    <Bar dataKey="saldo" name="Falta faturar" stackId="a" fill="var(--primary)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="p-3">Contrato</th>
                  <th className="p-3 text-right">Valor contratual</th>
                  <th className="p-3">Faturado acumulado</th>
                  <th className="p-3 text-right">Saldo físico</th>
                  <th className="p-3 text-right">Saldo financeiro</th>
                  <th className="p-3">Fim do prazo</th>
                  <th className="p-3">Falta</th>
                  <th className="p-3 text-right">Ritmo/mês</th>
                  <th className="p-3">Situação</th>
                </tr>
              </thead>
              <tbody>
                {view.linhas.length === 0 && (
                  <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">Nenhum contrato com esses filtros.</td></tr>
                )}
                {view.linhas.map((l) => (
                  <tr key={l.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3">
                      <Link to="/contratos/$id" params={{ id: l.id }} className="line-clamp-2 max-w-[260px] font-medium text-foreground hover:text-primary hover:underline" title={l.cliente}>{l.cliente}</Link>
                      <div className="text-xs text-muted-foreground">{l.numero}{l.uf ? ` · ${l.uf}` : ""}</div>
                    </td>
                    <td className="p-3 text-right">
                      <div className="font-medium">{l.r.contratado ? brl(l.r.contratado) : "—"}</div>
                      <div className="text-[11px] text-muted-foreground">{l.r.origemContratado === "qqp" ? "pela QQP" : l.r.origemContratado === "mensal" ? "mensal × vigência" : "sem valor cadastrado"}</div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{brl(l.r.faturado)}</span>
                        <span className="text-xs text-muted-foreground">{pct(l.r.pctFaturado)}</span>
                      </div>
                      <Progresso faturado={l.r.pctFaturado} tempo={l.r.pctTempo} />
                      {l.medidoNaoFaturado > 0 && <div className="mt-1 text-[11px] text-muted-foreground">+ {brl(l.medidoNaoFaturado)} medido sem NF</div>}
                    </td>
                    <td className="p-3 text-right">
                      <div className="font-medium">{brl(l.saldo.saldoFisico)}</div>
                      {precisaAtencao(l.saldo.alerta) && <div className="whitespace-nowrap text-[11px] font-medium text-destructive">{ALERTA_LABEL[l.saldo.alerta]}</div>}
                    </td>
                    <td className="p-3 text-right font-medium">{brl(l.r.saldo)}{l.r.excedente > 0 && <div className="text-[11px] text-destructive">{brl(l.r.excedente)} acima</div>}</td>
                    <td className="p-3">{l.r.fimPrazo ? fmtData(l.r.fimPrazo) : "—"}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5"><Hourglass className="h-3.5 w-3.5 text-muted-foreground" />{falta(l.r)}</div>
                      {l.r.pctTempo != null && <div className="text-[11px] text-muted-foreground">{pct(l.r.pctTempo)} do prazo decorrido</div>}
                    </td>
                    <td className="p-3 text-right">{l.r.ritmoNecessario != null ? brl(l.r.ritmoNecessario) : "—"}</td>
                    <td className="p-3"><Badge className={cn("whitespace-nowrap", TONE[l.r.situacao])}>{SITUACAO_LABEL[l.r.situacao]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <p className="text-[11px] text-muted-foreground">
            Valor contratual: tabela QQP quando existe; senão valor mensal de referência × meses de vigência (prazo indeterminado: 12 meses), mais aditivos de valor. Saldo físico: valor − medido aprovado. Saldo financeiro: valor − faturado. Faturado: notas emitidas no Faturamento. Fim do prazo considera o término do aditivo vigente. A barra cinza marca quanto do prazo já passou.
          </p>
        </>
      )}
    </div>
  );
}

/** Barra de % faturado com marcador de % do prazo decorrido. */
function Progresso({ faturado, tempo }: { faturado: number | null; tempo: number | null }) {
  const f = Math.min(100, Math.max(0, (faturado ?? 0) * 100));
  return (
    <div className="relative mt-1 h-2 rounded-full bg-muted">
      <div className="h-2 rounded-full bg-success" style={{ width: `${f}%` }} />
      {tempo != null && <div className="absolute -top-0.5 h-3 w-0.5 rounded bg-muted-foreground" style={{ left: `${Math.min(100, tempo * 100)}%` }} title={`${Math.round(tempo * 100)}% do prazo`} />}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone = "text-primary" }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint: string; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Icon className={cn("h-4 w-4", tone)} />
      </div>
      <div className="mt-2 font-display text-2xl font-semibold">{value}</div>
      <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>
    </Card>
  );
}
