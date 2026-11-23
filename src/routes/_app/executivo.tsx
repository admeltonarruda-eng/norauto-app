import { ChartScroller } from "@/components/ChartScroller";
import { KpiCatalogoCard } from "@/components/KpiCatalogoCard";
import { ClienteNome } from "@/components/ClientLogo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useQuery } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { useMemo, useState } from "react";
import { ComposicaoGrafico } from "@/components/dados/ComposicaoGrafico";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Briefcase, CalendarClock, Percent, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { PanelFilterBar } from "@/components/PanelFilterBar";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { brl, brlCompact, EMPRESA_LABEL, fmtData, normEmpresa, UF_NOME, validatePanelFilters, type PanelFilters } from "@/lib/panel-filters";
import { concentracao, glosaPct, impactoReajuste, isEmAprovacao, totals, type MeasRow } from "@/lib/measurement-finance";
import { hojeIso } from "@/lib/billing-status";
import { PageTabs, PAINEIS_TABS } from "@/components/PageTabs";

export const Route = createFileRoute("/_app/executivo")({
  validateSearch: (s: Record<string, unknown>) => validatePanelFilters(s),
  head: () => ({
    meta: [
      { title: "Painel executivo · Norauto Gestão" },
      { name: "description", content: "Caminho do dinheiro: contratado, medido, aprovado, faturado e recebido, com carteira, concentração e reajustes." },
      { property: "og:title", content: "Painel executivo · Norauto" },
      { property: "og:description", content: "Contratado, medido, aprovado, faturado e recebido em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
  errorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} title="Não foi possível carregar o painel executivo" />,
  notFoundComponent: () => <RouteNotFound title="Painel executivo indisponível" />,
});

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const EMP_COLOR: Record<string, string> = { NRT: "var(--primary)", LOG: "var(--accent)", "NRT-MANAUS": "var(--warning)" };

type Contract = { id: string; numero_contrato: string; contratada: string; uf: string | null; empresa_norauto: string | null; status: string; data_inicio: string; data_vencimento: string; prazo_indeterminado: boolean; vigencia_meses: number | null; proximo_reajuste: string | null; situacao_reajuste: string | null };
type Front = { id: string; contract_id: string; nome: string; empresa_norauto: string | null; responsavel: string | null; valor_contratual: number | null; valor_mensal_medio: number | null; proximo_reajuste: string | null; indice_reajuste: string | null; aplicacao_reajuste: string | null; ativo: boolean };

const mensal = (f: Front) => Number(f.valor_mensal_medio ?? f.valor_contratual ?? 0) || 0;
const mesesEntre = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / (30.4375 * 86400000)));

function Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/executivo" });
  const [indice, setIndice] = useState("4,5");
  const hoje = hojeIso();

  const q = useQuery({
    queryKey: ["executivo"],
    queryFn: async () => {
      const [c, f, fm, qqp, bc] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,uf,empresa_norauto,status,data_inicio,data_vencimento,prazo_indeterminado,vigencia_meses,proximo_reajuste,situacao_reajuste"),
        supabase.from("billing_fronts").select("id,contract_id,nome,empresa_norauto,responsavel,valor_contratual,valor_mensal_medio,proximo_reajuste,indice_reajuste,aplicacao_reajuste,ativo"),
        supabase.rpc("finance_monthly"),
        supabase.from("qqp_items").select("contract_id,quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").limit(10000),
        supabase.from("billing_cycles").select("contract_id,front_id,competencia,valor_faturado,valor_pago,nf_emitida_em,pago_em").limit(10000),
      ]);
      const e = c.error ?? f.error ?? fm.error ?? qqp.error ?? bc.error;
      if (e) throw e;
      return { contracts: (c.data ?? []) as Contract[], fronts: (f.data ?? []) as Front[], fin: fm.data ?? [], qqp: qqp.data ?? [], cycles: bc.data ?? [] };
    },
  });

  const d = q.data;
  const view = useMemo(() => {
    if (!d) return null;
    const frontsBy = new Map<string, Front[]>();
    d.fronts.filter((f) => f.ativo).forEach((f) => frontsBy.set(f.contract_id, [...(frontsBy.get(f.contract_id) ?? []), f]));
    const frontOk = (f: Front) => (!search.empresa || normEmpresa(f.empresa_norauto) === search.empresa) && (!search.responsavel || (f.responsavel ?? "") === search.responsavel);
    const contracts = d.contracts.filter((c) => {
      if (search.uf && c.uf !== search.uf) return false;
      if (search.cliente && c.contratada !== search.cliente) return false;
      if (search.empresa || search.responsavel) {
        const fs = frontsBy.get(c.id) ?? [];
        if (fs.length) return fs.some(frontOk);
        return !search.responsavel && normEmpresa(c.empresa_norauto) === search.empresa;
      }
      return true;
    });
    const ids = new Set(contracts.map((c) => c.id));
    const fronts = d.fronts.filter((f) => f.ativo && ids.has(f.contract_id) && frontOk(f));
    const ativos = contracts.filter((c) => c.status !== "vencido");
    const ativosIds = new Set(ativos.map((c) => c.id));

    // Valor contratado: QQP quando existe; senão mensal de referência × meses de vigência.
    const qqpBy = new Map<string, number>();
    d.qqp.forEach((r: any) => {
      const v = Number(r.quantidade_contratada || 0) * Number(r.preco_unitario || 0) + Number(r.quantidade_aditivo || 0) * Number(r.preco_unitario_aditivo ?? r.preco_unitario ?? 0);
      qqpBy.set(r.contract_id, (qqpBy.get(r.contract_id) ?? 0) + v);
    });
    const mensalBy = new Map<string, number>();
    fronts.forEach((f) => mensalBy.set(f.contract_id, (mensalBy.get(f.contract_id) ?? 0) + mensal(f)));
    let contratado = 0, viaQqp = 0;
    contracts.forEach((c) => {
      const qv = qqpBy.get(c.id) ?? 0;
      if (qv > 0) { contratado += qv; viaQqp++; return; }
      const meses = c.prazo_indeterminado ? 12 : c.vigencia_meses ?? mesesEntre(c.data_inicio, c.data_vencimento);
      contratado += (mensalBy.get(c.id) ?? 0) * meses;
    });

    const fin = (d.fin as any[]).filter((r) => ids.has(r.contract_id));
    const rows: MeasRow[] = fin.map((r) => ({ status: r.status, bruto: r.bruto, glosa: r.glosa, glosa_sla: r.glosa_sla, liquido: r.liquido }));
    const t = totals(rows);
    const frontIds = new Set(fronts.map((f) => f.id));
    const cyc = (d.cycles as any[]).filter((c) => frontIds.has(c.front_id));
    const faturado = cyc.filter((c) => c.nf_emitida_em).reduce((s, c) => s + Number(c.valor_faturado ?? 0), 0);
    const recebido = cyc.filter((c) => c.pago_em).reduce((s, c) => s + Number(c.valor_pago ?? c.valor_faturado ?? 0), 0);
    const aReceber = Math.max(0, faturado - recebido);
    const metaMensal = fronts.filter((f) => ativosIds.has(f.contract_id)).reduce((s, f) => s + mensal(f), 0);

    const funil = [
      { etapa: "Contratado", valor: contratado },
      { etapa: "Medido (bruto)", valor: t.medidoBruto },
      { etapa: "Aprovado (líquido)", valor: t.aprovadoLiquido },
      { etapa: "Faturado", valor: faturado },
      { etapa: "Recebido", valor: recebido },
    ];

    // Evolução: últimos 12 meses
    const now = new Date();
    const meses = Array.from({ length: 12 }, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      return { key, mes: `${MESES[dt.getMonth()]}/${String(dt.getFullYear()).slice(2)}`, liquido: 0, glosa: 0, sla: 0, emAprovacao: 0, faturado: 0, meta: Math.round(metaMensal) };
    });
    const idx = new Map(meses.map((m, i) => [m.key, i]));
    fin.forEach((r: any) => {
      const i = idx.get(String(r.mes).slice(0, 7));
      if (i == null) return;
      if (r.status === "aprovado") { meses[i].liquido += Number(r.liquido ?? 0); meses[i].glosa += Number(r.glosa ?? 0); meses[i].sla += Number(r.glosa_sla ?? 0); }
      else if (isEmAprovacao(r.status)) meses[i].emAprovacao += Number(r.liquido ?? 0);
    });
    cyc.forEach((c) => { const i = idx.get(String(c.competencia).slice(0, 7)); if (i != null && c.nf_emitida_em) meses[i].faturado += Number(c.valor_faturado ?? 0); });

    // Carteira
    const porEmpresa = new Map<string, number>();
    fronts.filter((f) => ativosIds.has(f.contract_id)).forEach((f) => { const k = normEmpresa(f.empresa_norauto); porEmpresa.set(k, (porEmpresa.get(k) ?? 0) + mensal(f)); });
    const porEstado = new Map<string, number>();
    ativos.forEach((c) => { const k = UF_NOME[c.uf ?? ""] ?? c.uf ?? "—"; porEstado.set(k, (porEstado.get(k) ?? 0) + (mensalBy.get(c.id) ?? 0)); });
    const porCliente = new Map<string, number>();
    ativos.forEach((c) => porCliente.set(c.contratada, (porCliente.get(c.contratada) ?? 0) + (mensalBy.get(c.id) ?? 0)));
    const clientes = Array.from(porCliente, ([cliente, valor]) => ({ cliente, valor })).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
    const totCli = clientes.reduce((s, x) => s + x.valor, 0);
    let acc = 0;
    const pareto = clientes.slice(0, 10).map((x) => { acc += x.valor; return { cliente: x.cliente.length > 22 ? `${x.cliente.slice(0, 22)}…` : x.cliente, nome: x.cliente, valor: Math.round(x.valor), acumulado: totCli ? Math.round((acc / totCli) * 1000) / 10 : 0 }; });

    // Reajustes pendentes (data passada ou em até 60 dias, não aplicados)
    const em60 = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const cById = new Map(contracts.map((c) => [c.id, c]));
    const reajustes = fronts
      .filter((f) => ativosIds.has(f.contract_id) && f.proximo_reajuste && f.proximo_reajuste <= em60 && !/^(sim)$/i.test(f.aplicacao_reajuste ?? "") && !/SEM REAJUSTE/i.test(cById.get(f.contract_id)?.situacao_reajuste ?? ""))
      .map((f) => ({ f, c: cById.get(f.contract_id)!, atrasado: f.proximo_reajuste! < hoje }))
      .sort((a, b) => a.f.proximo_reajuste!.localeCompare(b.f.proximo_reajuste!));

    // Vencimentos dos próximos 6 meses com receita mensal em risco
    const em180 = new Date(Date.now() + 182 * 86400000).toISOString().slice(0, 10);
    const vencendo = ativos
      .filter((c) => !c.prazo_indeterminado && c.data_vencimento >= hoje && c.data_vencimento <= em180)
      .map((c) => ({ c, mensal: mensalBy.get(c.id) ?? 0 }))
      .sort((a, b) => a.c.data_vencimento.localeCompare(b.c.data_vencimento));

    return {
      contracts, fronts, ativos, t, contratado, viaQqp, faturado, recebido, aReceber, metaMensal, funil, meses,
      porEmpresa: Array.from(porEmpresa, ([k, v]) => ({ key: k, name: EMPRESA_LABEL[k] ?? k, value: Math.round(v) })),
      porEstado: Array.from(porEstado, ([estado, valor]) => ({ estado, valor: Math.round(valor) })),
      pareto, top5: concentracao(clientes.map((x) => x.valor), 5), reajustes, vencendo,
      vencendoMensal: vencendo.reduce((s, x) => s + x.mensal, 0),
    };
  }, [d, search.uf, search.cliente, search.empresa, search.responsavel, hoje]);

  const pct = Number(indice.replace(",", ".")) || 0;
  const impactoTotal = view ? view.reajustes.reduce((s, r) => s + impactoReajuste(mensal(r.f), pct), 0) : 0;
  const setFilters = (f: PanelFilters) => navigate({ search: f });
  const opts = (vals: (string | null | undefined)[], label?: (v: string) => string) =>
    Array.from(new Set(vals.filter(Boolean) as string[])).sort().map((v) => ({ value: v, label: label ? label(v) : v }));

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <PageTabs tabs={PAINEIS_TABS} />
      <CabecalhoModulo titulo="Painel executivo" descricao={<>Do contratado ao recebido: carteira, resultados, concentração e reajustes</>} />
      <KpiCatalogoCard />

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
      {q.isLoading && <Card className="p-12 text-center text-muted-foreground">Carregando indicadores…</Card>}

      {view && (
        <>
          <FaixaKpis id="routes-app-executivo-tsx-200">
            <Kpi icon={Briefcase} label="Carteira ativa" value={`${view.ativos.length}`} hint={`contratos · ${view.fronts.length} frentes`} />
            <Kpi icon={Receipt} label="Faturamento mensal previsto" value={brlCompact(view.metaMensal)} hint="soma das frentes ativas" />
            <Kpi icon={TrendingUp} label="Aprovado (líquido)" value={brlCompact(view.t.aprovadoLiquido)} hint={`${brlCompact(view.t.emAprovacaoLiquido)} em aprovação`} tone="text-success" />
            <Kpi icon={TrendingDown} label="Glosa + SLA" value={`${(glosaPct(view.t) * 100).toFixed(1)}%`} hint={`${brlCompact(view.t.aprovadoGlosa + view.t.aprovadoSla)} sobre o bruto aprovado`} tone="text-destructive" />
            <Kpi icon={Wallet} label="A receber" value={brlCompact(view.aReceber)} hint={`${brlCompact(view.recebido)} recebidos`} />
            <Kpi icon={CalendarClock} label="Receita em renovação" value={brlCompact(view.vencendoMensal)} hint={`/mês · ${view.vencendo.length} vencem em 6 meses`} tone="text-warning-foreground" />
          </FaixaKpis>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <Card className="p-4 xl:col-span-2">
              <h2 className="font-display text-base font-semibold">Caminho do dinheiro</h2>
              <p className="text-xs text-muted-foreground">Cada barra mostra quanto da etapa anterior avançou</p>
              <ul className="mt-4 space-y-3">
                {view.funil.map((f, i) => {
                  const base = view.funil[0].valor || 1;
                  const prev = i > 0 ? view.funil[i - 1].valor : null;
                  return (
                    <li key={f.etapa}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium">{f.etapa}</span>
                        <span className="font-display font-semibold">{brlCompact(f.valor)}</span>
                      </div>
                      <div className="mt-1 h-3 rounded-full bg-muted">
                        <div className="h-3 rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, (f.valor / base) * 100)}%`, opacity: 1 - i * 0.12 }} />
                      </div>
                      {prev != null && <div className="mt-0.5 text-2xs text-muted-foreground">{prev > 0 ? `${((f.valor / prev) * 100).toFixed(1)}% da etapa anterior` : "—"}</div>}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-2xs text-muted-foreground">Contratado: tabela QQP em {view.viaQqp} contrato(s); nos demais, valor mensal de referência × meses de vigência.</p>
            </Card>

            <Card className="p-4 xl:col-span-3">
              <h2 className="font-display text-base font-semibold">Como a receita evoluiu mês a mês? (R$)</h2>
              <p className="text-xs text-muted-foreground">Líquido aprovado, glosas, em aprovação e faturado × meta mensal prevista</p>
              <div className="mt-2 h-72">
                <ChartScroller count={view.meses.length} perItem={56} mobileHeight={264} className="h-full"><ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={view.meses}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} width={70} />
                    <Tooltip formatter={(v: number, n: string) => [brl(v), n]} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="liquido" name="Líquido aprovado" stackId="a" fill="var(--primary)" />
                    <Bar dataKey="glosa" name="Glosa" stackId="a" fill="var(--destructive)" />
                    <Bar dataKey="sla" name="SLA" stackId="a" fill="var(--color-chart-2)" />
                    <Bar dataKey="emAprovacao" name="Em aprovação" stackId="a" fill="var(--warning)" radius={[4, 4, 0, 0]} />
                    <Line dataKey="faturado" name="Faturado" stroke="var(--success)" strokeWidth={2} dot={{ r: 2 }} />
                    <Line dataKey="meta" name="Meta mensal" stroke="var(--muted-foreground)" strokeDasharray="5 4" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer></ChartScroller>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Quanto cada empresa Norauto fatura por mês?</h2>
              <p className="text-xs text-muted-foreground">Faturamento mensal previsto · Unidade: R$/mês · Fonte: frentes de faturamento</p>
              <div className="h-48">
                <ComposicaoGrafico dados={view.porEmpresa.map((e) => ({ name: e.name, value: e.value, color: EMP_COLOR[e.key] ?? "var(--muted-foreground)" }))} formatar={brlCompact} unidade="R$/mês" pizza={{ innerRadius: 45, outerRadius: 72 }} />
              </div>
              <ul className="space-y-1 text-xs">
                {view.porEmpresa.map((e) => (
                  <li key={e.key} className="flex justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: EMP_COLOR[e.key] ?? "var(--muted-foreground)" }} />{e.name}</span><b>{brlCompact(e.value)}</b></li>
                ))}
              </ul>
            </Card>
            <Card className="p-4 lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold">Quanto a receita depende dos maiores clientes?</h2>
                  <p className="text-xs text-muted-foreground">10 maiores clientes e participação acumulada</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${view.top5 > 0.6 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>5 maiores = {(view.top5 * 100).toFixed(0)}% da receita</span>
              </div>
              <div className="mt-2 h-64">
                <ChartScroller count={view.pareto.length} perItem={72} mobileHeight={232} className="h-full"><ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={view.pareto} margin={{ bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="cliente" tick={{ fontSize: 9 }} angle={-30} textAnchor="end" interval={0} />
                    <YAxis yAxisId="v" tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} width={70} label={{ value: "R$/mês", angle: -90, position: "insideLeft", fontSize: 10 }} />
                    <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10 }} width={36} label={{ value: "% acumulado", angle: 90, position: "insideRight", fontSize: 10 }} />
                    <Tooltip formatter={(v: number, n: string) => (n === "Acumulado" ? `${v}%` : brl(v))} labelFormatter={(_l, p) => p?.[0]?.payload?.nome ?? ""} />
                    <Bar yAxisId="v" dataKey="valor" name="Mensal previsto" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="p" dataKey="acumulado" name="Acumulado" stroke="var(--warning)" strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer></ChartScroller>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Percent className="h-4 w-4 text-primary" />Reajustes pendentes</h2>
                  <p className="text-xs text-muted-foreground">Atrasados ou previstos em até 60 dias, ainda não aplicados</p>
                </div>
                <label className="flex items-center gap-2 text-xs">Índice estimado (%)
                  <Input className="h-8 w-20" value={indice} onChange={(e) => setIndice(e.target.value)} inputMode="decimal" aria-label="Índice estimado de reajuste em porcentagem" />
                </label>
              </div>
              <div className="mt-3 rounded-md bg-primary/5 p-3 text-sm">
                Impacto estimado: <b>{brl(impactoTotal)}</b> por mês · <b>{brl(impactoTotal * 12)}</b> em 12 meses
              </div>
              <ul className="mt-2 max-h-72 divide-y overflow-y-auto">
                {view.reajustes.map(({ f, c, atrasado }) => (
                  <li key={f.id} className="flex items-start justify-between gap-2 py-2 text-xs">
                    <Link to="/contratos/$id" params={{ id: c.id }} className="min-w-0 hover:underline">
                      <ClienteNome nome={c.contratada} className="font-medium" />
                      <div className="text-muted-foreground">{f.nome} · {f.indice_reajuste ?? "índice não definido"}{f.aplicacao_reajuste ? ` · ${f.aplicacao_reajuste}` : ""}</div>
                    </Link>
                    <div className="shrink-0 text-right">
                      <div className={atrasado ? "font-medium text-destructive" : ""}>{fmtData(f.proximo_reajuste)}{atrasado ? " (atrasado)" : ""}</div>
                      <div className="text-muted-foreground">+{brl(impactoReajuste(mensal(f), pct))}/mês</div>
                    </div>
                  </li>
                ))}
                {view.reajustes.length === 0 && <li className="py-3 text-sm text-muted-foreground">Nenhum reajuste pendente.</li>}
              </ul>
            </Card>

            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Quais estados geram mais receita? (R$/mês)</h2>
              <div className="mt-2 h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={view.porEstado} layout="vertical" margin={{ left: 8 }}>
                    <XAxis type="number" tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="estado" width={80} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => brl(v)} />
                    <Bar dataKey="valor" name="Mensal previsto" fill="var(--primary)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <h3 className="mt-4 font-display text-sm font-semibold">Vencimentos nos próximos 6 meses</h3>
              <ul className="mt-1 max-h-48 divide-y overflow-y-auto">
                {view.vencendo.map(({ c, mensal: m }) => (
                  <li key={c.id} className="flex justify-between gap-2 py-1.5 text-xs">
                    <Link to="/contratos/$id" params={{ id: c.id }} className="min-w-0 truncate hover:underline"><span className="inline-flex min-w-0 items-center gap-1"><ClienteNome nome={c.contratada} tamanho="xs" /><span className="shrink-0">· {c.numero_contrato}</span></span></Link>
                    <span className="shrink-0 text-muted-foreground">{fmtData(c.data_vencimento)} · {brlCompact(m)}/mês</span>
                  </li>
                ))}
                {view.vencendo.length === 0 && <li className="py-2 text-sm text-muted-foreground">Nenhum vencimento no período.</li>}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone = "text-primary" }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint: string; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-muted-foreground">{label}</span><Icon className={`h-4 w-4 shrink-0 ${tone}`} /></div>
      <div className="mt-2 font-display text-xl font-semibold sm:text-2xl">{value}</div>
      <div className="mt-1 text-2xs text-muted-foreground">{hint}</div>
    </Card>
  );
}
