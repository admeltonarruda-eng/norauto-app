import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Building2, ClipboardCheck, Eye, Receipt, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { PageTabs, PAINEIS_TABS } from "@/components/PageTabs";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { useFilial } from "@/hooks/use-filial";
import { brl, brlCompact } from "@/lib/panel-filters";
import { billingStatus, hojeIso } from "@/lib/billing-status";
import { isEmAprovacao, isMedido } from "@/lib/measurement-finance";
import { fimDoPrazo } from "@/lib/contract-revenue";
import { analisarContrato } from "@/lib/contract-health";
import { situacaoLiberacao } from "@/lib/auto-measurement";
import { acaoAtrasada, situacaoValidade } from "@/lib/sgg-requisitos";
import {
  aderencia, FAIXA_LABEL, MESES_ABREV, ORC_COLS, parseCompetencia, pendenciasDaFilial, planoDoContrato, somarPorFilial, totalGeral,
  totaisVazios, type FaixaAderencia, type TotaisFilial,
} from "@/lib/filial-panel";
import { cn } from "@/lib/utils";

type Search = { ano?: number };

export const Route = createFileRoute("/_app/por-filial")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const a = Number(s.ano);
    return { ano: Number.isInteger(a) && a >= 2020 && a <= 2040 ? a : undefined };
  },
  head: () => ({
    meta: [
      { title: "Painel por filial · Norauto Gestão" },
      { name: "description", content: "Plano da receita, medido e faturado de cada filial Norauto, com as pendências de faturamento, contratos e SGG." },
      { property: "og:title", content: "Painel por filial · Norauto" },
      { property: "og:description", content: "Total de cada unidade comparado com o plano da receita e os demais processos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
  errorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} title="Não foi possível carregar o painel por filial" />,
  notFoundComponent: () => <RouteNotFound title="Painel por filial indisponível" />,
});

const FAIXA_TONE: Record<FaixaAderencia, string> = {
  no_plano: "bg-success text-success-foreground",
  atencao: "bg-warning text-warning-foreground",
  abaixo: "bg-destructive text-destructive-foreground",
  sem_plano: "bg-muted text-muted-foreground",
};
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const SEM = "__sem__";

function Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/por-filial" });
  const hoje = hojeIso();
  const anoAtual = Number(hoje.slice(0, 4));
  const ano = search.ano ?? anoAtual;
  const ateMes = ano < anoAtual ? 12 : ano > anoAtual ? 12 : Number(hoje.slice(5, 7));
  const fil = useFilial();

  const q = useQuery({
    queryKey: ["painel-por-filial", ano],
    queryFn: async () => {
      const [c, cf, f, m, bc, b, ap, col, docs, acoes] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,filial_id,status,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado,proximo_reajuste,situacao_reajuste,termos_aditivos"),
        supabase.from("contract_filiais").select("contract_id,filial_id"),
        supabase.from("billing_fronts").select("contract_id,valor_contratual,valor_mensal_medio,ativo"),
        supabase.from("measurements").select("id,contract_id,competencia,status,valor_liquido").limit(10000),
        supabase.from("billing_cycles").select("contract_id,measurement_id,bmm_previsto,bmm_enviado_em,nf_prevista,nf_emitida_em,vencimento,pago_em,atraso_cliente,valor_faturado").limit(10000),
        supabase.from("budgets").select("id,contract_id,status,budget_lines(" + ORC_COLS.join(",") + ")").eq("year", ano),
        supabase.from("bm_send_approvals").select("measurement_id,decisao,valor_liquido_aprovado,motivo"),
        supabase.from("sgg_colaboradores").select("filial_id,ativo").limit(10000),
        supabase.from("sgg_documentos").select("filial_id,escopo,tipo,contract_id,colaborador_id,veiculo_id,validade,created_at").limit(10000),
        supabase.from("sgg_acoes").select("filial_id,status,prazo").limit(10000),
      ]);
      const e = c.error ?? cf.error ?? f.error ?? m.error ?? bc.error ?? b.error ?? ap.error ?? col.error ?? docs.error ?? acoes.error;
      if (e) throw e;
      return {
        contracts: c.data ?? [], extras: cf.data ?? [], fronts: f.data ?? [], meds: m.data ?? [], cycles: bc.data ?? [],
        budgets: (b.data ?? []) as unknown as { contract_id: string; status: string; budget_lines: Record<string, number | null>[] }[],
        approvals: ap.data ?? [], colabs: col.data ?? [], docs: docs.data ?? [], acoes: acoes.data ?? [],
      };
    },
  });

  const view = useMemo(() => {
    const d = q.data;
    if (!d) return null;
    const filialDe = new Map(d.contracts.map((c) => [c.id, c.filial_id ?? null]));
    const parcelas: { filialId: string | null; t: Partial<TotaisFilial> }[] = [];
    const hojeDate = new Date(`${hoje}T00:00:00Z`);

    const mensalBy = new Map<string, number>();
    d.fronts.filter((x) => x.ativo).forEach((x) => mensalBy.set(x.contract_id, (mensalBy.get(x.contract_id) ?? 0) + (Number(x.valor_mensal_medio ?? x.valor_contratual ?? 0) || 0)));
    const orcBy = new Map<string, number[]>();
    const budgetsOrd = [...d.budgets].sort((a, b) => Number(b.status === "active") - Number(a.status === "active"));
    budgetsOrd.forEach((bg) => {
      if (orcBy.has(bg.contract_id)) return;
      orcBy.set(bg.contract_id, ORC_COLS.map((k) => bg.budget_lines.reduce((s, l) => s + (Number(l[k]) || 0), 0)));
    });

    let origemOrc = 0;
    for (const c of d.contracts) {
      const fim = fimDoPrazo(c);
      const plano = planoDoContrato({ inicio: c.data_inicio, fim, mensalRef: mensalBy.get(c.id) ?? 0, orcamentoMensal: orcBy.get(c.id) ?? null, ano, ateMes });
      if (plano.origem === "orcamento") origemOrc++;
      const a = analisarContrato(c, hojeDate);
      parcelas.push({
        filialId: c.filial_id ?? null,
        t: {
          contratos: 1,
          contratosAtivos: !fim || fim >= hoje ? 1 : 0,
          planoAno: plano.planoAno,
          planoAteMes: plano.planoAteMes,
          contratosVencidos: a.prazo === "vencido" ? 1 : 0,
          contratosVencendo: a.prazo === "critico" || a.prazo === "atencao" ? 1 : 0,
        },
      });
    }

    const libBy = new Map(d.approvals.map((x) => [x.measurement_id, x]));
    const medById = new Map(d.meds.map((x) => [x.id, x]));
    for (const x of d.meds) {
      const fid = filialDe.get(x.contract_id) ?? null;
      const comp = parseCompetencia(x.competencia);
      const s = String(x.status);
      const liq = Number(x.valor_liquido) || 0;
      const noPeriodo = !!comp && comp.ano === ano && comp.mes <= ateMes;
      parcelas.push({
        filialId: fid,
        t: {
          medido: noPeriodo && isMedido(s) ? liq : 0,
          aprovado: noPeriodo && s === "aprovado" ? liq : 0,
          emAprovacao: isEmAprovacao(s) ? liq : 0,
          emAprovacaoQtd: isEmAprovacao(s) ? 1 : 0,
          aguardandoLiberacao: s === "aprovado" && !situacaoLiberacao(x, libBy.get(x.id) as never).liberado ? 1 : 0,
        },
      });
    }

    for (const cy of d.cycles) {
      const fid = filialDe.get(cy.contract_id) ?? null;
      const valor = Number(cy.valor_faturado ?? (cy.measurement_id ? medById.get(cy.measurement_id)?.valor_liquido : 0) ?? 0) || 0;
      const st = billingStatus(cy, hoje);
      parcelas.push({
        filialId: fid,
        t: {
          faturado: cy.nf_emitida_em && cy.nf_emitida_em.startsWith(String(ano)) ? valor : 0,
          faturamentoAtrasado: st.tone === "danger" && (st.stage === "bmm" || st.stage === "nf") ? 1 : 0,
          recebimentoVencidoQtd: st.vencidoDias != null ? 1 : 0,
          recebimentoVencidoValor: st.vencidoDias != null ? valor : 0,
        },
      });
    }

    d.colabs.filter((x) => x.ativo).forEach((x) => parcelas.push({ filialId: x.filial_id ?? null, t: { colaboradores: 1 } }));
    const ultimoDoc = new Map<string, (typeof d.docs)[number]>();
    for (const doc of d.docs) {
      const k = `${doc.escopo}|${doc.colaborador_id ?? doc.veiculo_id ?? doc.contract_id ?? "empresa"}|${doc.tipo}|${doc.filial_id ?? ""}`;
      const prev = ultimoDoc.get(k);
      if (!prev || (doc.created_at ?? "") > (prev.created_at ?? "")) ultimoDoc.set(k, doc);
    }
    ultimoDoc.forEach((doc) => {
      const s = situacaoValidade(doc.validade, hoje);
      parcelas.push({ filialId: doc.filial_id ?? null, t: { docsVencidos: s === "vencido" ? 1 : 0, docsAVencer: s === "a_vencer" ? 1 : 0 } });
    });
    d.acoes.forEach((x) => parcelas.push({ filialId: x.filial_id ?? null, t: { acoesAtrasadas: acaoAtrasada(x, hoje) ? 1 : 0 } }));

    const porFilial = somarPorFilial(parcelas);
    const compartilhados = new Map<string, number>();
    d.extras.forEach((x) => compartilhados.set(x.filial_id, (compartilhados.get(x.filial_id) ?? 0) + 1));

    const unidades = fil.todas
      .filter((u) => u.ativo)
      .map((u) => ({ id: u.id, nome: u.nome, cnpj: u.cnpj, matriz: u.is_matriz, t: porFilial.get(u.id) ?? totaisVazios(), compartilhados: compartilhados.get(u.id) ?? 0 }));
    const semFilial = porFilial.get(null);
    if (semFilial && (semFilial.contratos || semFilial.colaboradores)) {
      unidades.push({ id: SEM, nome: "Sem filial definida", cnpj: null, matriz: false, t: semFilial, compartilhados: 0 });
    }
    unidades.sort((a, b) => b.t.planoAteMes - a.t.planoAteMes || b.t.contratos - a.t.contratos || a.nome.localeCompare(b.nome));
    const total = totalGeral(unidades.map((u) => u.t));
    const chart = unidades
      .filter((u) => u.t.planoAteMes || u.t.medido || u.t.faturado)
      .map((u) => ({ nome: u.nome.replace(/^Norauto\s+/i, "").replace(/^Filial\s+/i, ""), completo: u.nome, plano: Math.round(u.t.planoAteMes), medido: Math.round(u.t.medido), faturado: Math.round(u.t.faturado) }));
    return { unidades, total, chart, origemOrc };
  }, [q.data, fil.todas, ano, ateMes, hoje]);

  const anos = [anoAtual - 1, anoAtual, anoAtual + 1, anoAtual + 2];
  const periodo = `JAN–${MESES_ABREV[ateMes - 1]}/${ano}`;

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <PageTabs tabs={PAINEIS_TABS} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Painel por filial</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Total de cada unidade comparado com o plano da receita · {periodo}</p>
        </div>
        <NativeSelect
          className="h-9 rounded-md border bg-background px-3 text-sm"
          aria-label="Ano"
          value={ano}
          onChange={(e) => navigate({ search: { ano: Number(e.target.value) === anoAtual ? undefined : Number(e.target.value) } })}
        >
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </NativeSelect>
      </div>

      {fil.ativa && (
        <Card className="flex flex-wrap items-center justify-between gap-2 border-primary/40 bg-primary/5 p-3 text-sm">
          <span>Mostrando só <b>{fil.ativa.nome}</b>. As outras unidades aparecem zeradas.</span>
          {fil.master && <Button size="sm" variant="outline" onClick={() => fil.trocar(null)}>Ver todas as unidades</Button>}
        </Card>
      )}

      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      {(q.isLoading || fil.carregando) && <Card className="p-12 text-center text-muted-foreground">Carregando unidades…</Card>}

      {view && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Kpi icon={Building2} label="Unidades" value={String(view.unidades.filter((u) => u.t.contratos).length)} hint={`com contrato · ${view.total.contratosAtivos} contratos vigentes`} />
            <Kpi icon={Target} label="Plano da receita" value={brlCompact(view.total.planoAteMes)} hint={`${periodo} · ${brlCompact(view.total.planoAno)} no ano`} />
            <Kpi icon={ClipboardCheck} label="Medido" value={brlCompact(view.total.medido)} hint={`${pct(aderencia(view.total.medido, view.total.planoAteMes).pct)} do plano · ${brlCompact(view.total.aprovado)} aprovado`} tone="text-primary" />
            <Kpi icon={Receipt} label="Faturado (NF)" value={brlCompact(view.total.faturado)} hint={`${pct(aderencia(view.total.faturado, view.total.planoAteMes).pct)} do plano em ${ano}`} tone="text-success" />
            <Kpi icon={AlertTriangle} label="Pendências" value={String(pendenciasDaFilial(view.total))} hint="faturamento, recebimento, contratos, BM e SGG" tone="text-warning-foreground" />
          </div>

          {view.chart.length > 0 && (
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Plano × medido × faturado por unidade</h2>
              <p className="text-xs text-muted-foreground">{periodo}</p>
              <div className="mt-2" style={{ height: Math.max(240, view.chart.length * 44 + 60) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={view.chart} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="nome" width={150} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number, n: string) => [brl(v), n]} labelFormatter={(_, p) => p?.[0]?.payload?.completo ?? ""} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="plano" name="Plano da receita" fill="var(--muted-foreground)" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="medido" name="Medido" fill="var(--primary)" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="faturado" name="Faturado" fill="var(--success)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card className="overflow-x-auto p-0">
            <div className="border-b p-3">
              <h2 className="font-display text-base font-semibold">Receita por unidade</h2>
            </div>
            <table className="w-full min-w-[980px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="p-3">Unidade</th>
                  <th className="p-3 text-right">Contratos</th>
                  <th className="p-3 text-right">Plano no ano</th>
                  <th className="p-3 text-right">Plano até {MESES_ABREV[ateMes - 1]}</th>
                  <th className="p-3 text-right">Medido</th>
                  <th className="p-3">Aderência</th>
                  <th className="p-3 text-right">Faturado</th>
                  <th className="p-3 text-right">Em aprovação</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {view.unidades.map((u) => {
                  const ad = aderencia(u.t.medido, u.t.planoAteMes);
                  const adF = aderencia(u.t.faturado, u.t.planoAteMes);
                  return (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3">
                        <div className="font-medium">{u.nome}{u.matriz && <Badge variant="outline" className="ml-2 text-[10px]">Matriz</Badge>}</div>
                        <div className="text-xs text-muted-foreground">{u.cnpj ?? "—"}</div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="font-medium">{u.t.contratos}</div>
                        {u.compartilhados > 0 && <div className="text-[11px] text-muted-foreground">+{u.compartilhados} compartilhado(s)</div>}
                      </td>
                      <td className="p-3 text-right">{u.t.planoAno ? brl(u.t.planoAno) : "—"}</td>
                      <td className="p-3 text-right font-medium">{u.t.planoAteMes ? brl(u.t.planoAteMes) : "—"}</td>
                      <td className="p-3 text-right">
                        <div className="font-medium">{brl(u.t.medido)}</div>
                        {u.t.aprovado > 0 && <div className="text-[11px] text-muted-foreground">{brl(u.t.aprovado)} aprovado</div>}
                      </td>
                      <td className="p-3">
                        <Badge className={cn("whitespace-nowrap", FAIXA_TONE[ad.faixa])}>{ad.pct == null ? FAIXA_LABEL[ad.faixa] : `${pct(ad.pct)} · ${FAIXA_LABEL[ad.faixa]}`}</Badge>
                      </td>
                      <td className="p-3 text-right">
                        <div className="font-medium">{brl(u.t.faturado)}</div>
                        {adF.pct != null && <div className="text-[11px] text-muted-foreground">{pct(adF.pct)} do plano</div>}
                      </td>
                      <td className="p-3 text-right">
                        <div>{brl(u.t.emAprovacao)}</div>
                        {u.t.emAprovacaoQtd > 0 && <div className="text-[11px] text-muted-foreground">{u.t.emAprovacaoQtd} medição(ões)</div>}
                      </td>
                      <td className="p-3 text-right">
                        {fil.master && u.id !== SEM && fil.ativa?.id !== u.id && (
                          <Button size="sm" variant="ghost" onClick={() => fil.trocar(u.id)} title="Mostrar só esta unidade em todas as telas">
                            <Eye className="mr-1 h-3.5 w-3.5" /> Ver só esta
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t bg-muted/40 font-semibold">
                <tr>
                  <td className="p-3">Total</td>
                  <td className="p-3 text-right">{view.total.contratos}</td>
                  <td className="p-3 text-right">{brl(view.total.planoAno)}</td>
                  <td className="p-3 text-right">{brl(view.total.planoAteMes)}</td>
                  <td className="p-3 text-right">{brl(view.total.medido)}</td>
                  <td className="p-3">{pct(aderencia(view.total.medido, view.total.planoAteMes).pct)}</td>
                  <td className="p-3 text-right">{brl(view.total.faturado)}</td>
                  <td className="p-3 text-right">{brl(view.total.emAprovacao)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </Card>

          <Card className="overflow-x-auto p-0">
            <div className="border-b p-3">
              <h2 className="font-display text-base font-semibold">Demais processos por unidade</h2>
              <p className="text-xs text-muted-foreground">Situação de hoje. Números em destaque pedem ação.</p>
            </div>
            <table className="w-full min-w-[980px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="p-3">Unidade</th>
                  <th className="p-3 text-center">Contratos vencidos</th>
                  <th className="p-3 text-center">Vencem em 90 dias</th>
                  <th className="p-3 text-center">BM aguardando liberação</th>
                  <th className="p-3 text-center">BMM/NF atrasados</th>
                  <th className="p-3 text-center">Recebimentos vencidos</th>
                  <th className="p-3 text-center">Colaboradores</th>
                  <th className="p-3 text-center">Docs SGG vencidos</th>
                  <th className="p-3 text-center">Ações SGG atrasadas</th>
                </tr>
              </thead>
              <tbody>
                {view.unidades.map((u) => (
                  <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-medium">{u.nome}</td>
                    <Cel v={u.t.contratosVencidos} alerta />
                    <Cel v={u.t.contratosVencendo} aviso />
                    <Cel v={u.t.aguardandoLiberacao} aviso />
                    <Cel v={u.t.faturamentoAtrasado} alerta />
                    <Cel v={u.t.recebimentoVencidoQtd} alerta extra={u.t.recebimentoVencidoValor ? brlCompact(u.t.recebimentoVencidoValor) : undefined} />
                    <Cel v={u.t.colaboradores} />
                    <Cel v={u.t.docsVencidos} alerta extra={u.t.docsAVencer ? `+${u.t.docsAVencer} a vencer` : undefined} />
                    <Cel v={u.t.acoesAtrasadas} alerta />
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="flex flex-wrap gap-3 text-xs">
            <Link to="/faturamento" className="text-primary hover:underline">Abrir faturamento</Link>
            <Link to="/medicoes/andamento" className="text-primary hover:underline">Medições em andamento</Link>
            <Link to="/contratos/painel" className="text-primary hover:underline">Painel de contratos</Link>
            <Link to="/sgg" className="text-primary hover:underline">SGG</Link>
            <Link to="/filiais" className="text-primary hover:underline">Matriz e filiais</Link>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Cada contrato soma só na unidade principal; contratos compartilhados com outra unidade aparecem apenas como contagem, para o total bater.
            Plano da receita: orçamento (BP) do contrato no ano quando existe ({view.origemOrc} contrato(s)); senão o valor mensal de referência do faturamento × meses de vigência no ano.
            Medido: medições que saíram do rascunho, pelo líquido, com competência de janeiro até {MESES_ABREV[ateMes - 1]}. Faturado: notas emitidas em {ano} (valor da NF; se vazio, líquido da medição vinculada).
          </p>
        </>
      )}
    </div>
  );
}

function Cel({ v, alerta, aviso, extra }: { v: number; alerta?: boolean; aviso?: boolean; extra?: string }) {
  return (
    <td className="p-3 text-center">
      <span className={cn("font-medium", v > 0 && alerta && "text-destructive", v > 0 && aviso && "text-warning-foreground", v === 0 && "text-muted-foreground")}>{v}</span>
      {extra && <div className="text-[11px] text-muted-foreground">{extra}</div>}
    </td>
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
