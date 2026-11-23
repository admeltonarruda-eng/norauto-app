import { ChartScroller } from "@/components/ChartScroller";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Download, FileText, Plus, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { PanelFilterBar } from "@/components/PanelFilterBar";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { AGING_LABEL, agingFaixa, billingStatus, hojeIso, vencimentoDe, type AgingFaixa, type BillingTone } from "@/lib/billing-status";
import { brl, brlCompact, EMPRESA_LABEL, fmtData, normEmpresa, validatePanelFilters, type PanelFilters } from "@/lib/panel-filters";

export const Route = createFileRoute("/_app/faturamento")({
  validateSearch: (s: Record<string, unknown>) => validatePanelFilters(s),
  head: () => ({
    meta: [
      { title: "Faturamento · Norauto Gestão" },
      { name: "description", content: "Controle mensal de BMM, notas fiscais, vencimentos e recebimentos por frente de contrato." },
      { property: "og:title", content: "Faturamento · Norauto" },
      { property: "og:description", content: "Controle mensal de BMM, notas fiscais, vencimentos e recebimentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
  errorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} title="Não foi possível carregar o faturamento" />,
  notFoundComponent: () => <RouteNotFound title="Página de faturamento indisponível" />,
});

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const compLabel = (c: string) => `${MESES[+c.slice(5, 7) - 1]}/${c.slice(0, 4)}`;
const TONE: Record<BillingTone, string> = {
  ok: "bg-success/10 text-success",
  warning: "bg-warning/25 text-warning-foreground",
  danger: "bg-destructive/10 text-destructive",
  done: "bg-primary/10 text-primary",
  late: "bg-accent/10 text-accent",
  muted: "bg-muted text-muted-foreground",
};

type Front = {
  id: string; contract_id: string; nome: string; codigo_sistema: string | null; empresa_norauto: string | null; responsavel: string | null;
  prazo_vencimento_dias: number; tipo_documento: string | null; qtd_notas: string | null; impostos: string | null; forma_pagamento: string | null;
  precisa_pedido: string | null; periodo_corte: string | null; valor_mensal_medio: number | null;
  contracts: { numero_contrato: string; contratada: string; uf: string | null } | null;
};
type Cycle = {
  id: string; front_id: string; contract_id: string; competencia: string; periodo_inicio: string | null; periodo_fim: string | null;
  bmm_previsto: string | null; bmm_enviado_em: string | null; nf_prevista: string | null; nf_emitida_em: string | null;
  documento_tipo: string | null; documento_numero: string | null; valor_faturado: number | null; enviado_cliente_em: string | null;
  vencimento: string | null; pago_em: string | null; valor_pago: number | null; atraso_cliente: boolean; observacoes: string | null;
};

function currentComp() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`; }

function Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/faturamento" });
  const { isAnyRole } = useAuth();
  const canEdit = isAnyRole(["admin", "gestor", "analista", "fiscal"]);
  const canGenerate = isAnyRole(["admin", "gestor", "analista"]);
  const qc = useQueryClient();
  const hoje = hojeIso();
  const [edit, setEdit] = useState<{ cycle: Cycle; front: Front } | null>(null);

  const fronts = useQuery({
    queryKey: ["billing-fronts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("billing_fronts")
        .select("id,contract_id,nome,codigo_sistema,empresa_norauto,responsavel,prazo_vencimento_dias,tipo_documento,qtd_notas,impostos,forma_pagamento,precisa_pedido,periodo_corte,valor_mensal_medio,contracts(numero_contrato,contratada,uf)")
        .eq("ativo", true)
        .order("nome");
      if (error) throw error;
      return (data ?? []) as unknown as Front[];
    },
  });
  const cycles = useQuery({
    queryKey: ["billing-cycles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_cycles").select("*").order("competencia", { ascending: false }).limit(5000);
      if (error) throw error;
      return (data ?? []) as Cycle[];
    },
  });

  const comps = useMemo(() => {
    const s = new Set((cycles.data ?? []).map((c) => c.competencia.slice(0, 7)));
    s.add(currentComp());
    return Array.from(s).sort().reverse();
  }, [cycles.data]);
  const comp = search.competencia ?? (comps.includes(currentComp()) && (cycles.data ?? []).some((c) => c.competencia.startsWith(currentComp())) ? currentComp() : comps[0] ?? currentComp());

  const frontById = useMemo(() => new Map((fronts.data ?? []).map((f) => [f.id, f])), [fronts.data]);
  const passa = (f: Front | undefined, filters: PanelFilters) => {
    if (!f) return false;
    if (filters.empresa && normEmpresa(f.empresa_norauto) !== filters.empresa) return false;
    if (filters.responsavel && (f.responsavel ?? "—") !== filters.responsavel) return false;
    if (filters.uf && f.contracts?.uf !== filters.uf) return false;
    if (filters.cliente && f.contracts?.contratada !== filters.cliente) return false;
    return true;
  };

  const rows = useMemo(() =>
    (cycles.data ?? [])
      .filter((c) => c.competencia.startsWith(comp) && passa(frontById.get(c.front_id), search))
      .map((c) => ({ c, f: frontById.get(c.front_id)!, st: billingStatus(c, hoje) }))
      .sort((a, b) => (a.st.dias ?? 999) - (b.st.dias ?? 999)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [cycles.data, frontById, comp, search.empresa, search.responsavel, search.uf, search.cliente, hoje]);

  // Quanto há a receber e com que atraso? (R$) considera todos os meses (não só o selecionado)
  const receber = useMemo(() => {
    const faixas: Record<AgingFaixa, number> = { a_vencer: 0, ate_30: 0, ate_60: 0, ate_90: 0, mais_90: 0 };
    (cycles.data ?? []).forEach((c) => {
      if (!passa(frontById.get(c.front_id), search)) return;
      const fx = agingFaixa(c, hoje);
      if (fx) faixas[fx] += Number(c.valor_faturado ?? 0);
    });
    return (Object.keys(faixas) as AgingFaixa[]).map((k) => ({ faixa: AGING_LABEL[k], key: k, valor: Math.round(faixas[k]) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycles.data, frontById, search.empresa, search.responsavel, search.uf, search.cliente, hoje]);

  const k = useMemo(() => {
    const emitidas = rows.filter((r) => r.c.nf_emitida_em);
    const noPrazo = emitidas.filter((r) => r.st.nfNoPrazo !== false && !r.c.atraso_cliente).length;
    return {
      total: rows.length,
      hojeAmanha: rows.filter((r) => !r.c.nf_emitida_em && r.st.dias !== null && r.st.dias >= 0 && r.st.dias <= 1).length,
      atrasados: rows.filter((r) => r.st.tone === "danger" && r.st.stage !== "recebimento").length,
      emitidas: emitidas.length,
      pctNoPrazo: emitidas.length ? noPrazo / emitidas.length : null,
      faturado: emitidas.reduce((s, r) => s + Number(r.c.valor_faturado ?? 0), 0),
      recebido: rows.reduce((s, r) => s + Number(r.c.valor_pago ?? 0), 0),
      vencido: receber.filter((x) => x.key !== "a_vencer").reduce((s, x) => s + x.valor, 0),
      aReceber: receber.reduce((s, x) => s + x.valor, 0),
    };
  }, [rows, receber]);

  const porResp = useMemo(() => {
    const m = new Map<string, { resp: string; noPrazo: number; atrasado: number; pendente: number }>();
    rows.forEach(({ f, c, st }) => {
      const key = f.responsavel ?? "Sem responsável";
      const r = m.get(key) ?? { resp: key, noPrazo: 0, atrasado: 0, pendente: 0 };
      if (c.nf_emitida_em) { if (st.nfNoPrazo === false || c.atraso_cliente) r.atrasado++; else r.noPrazo++; }
      else if (st.tone === "danger") r.atrasado++;
      else r.pendente++;
      m.set(key, r);
    });
    return Array.from(m.values()).sort((a, b) => b.noPrazo + b.atrasado + b.pendente - (a.noPrazo + a.atrasado + a.pendente));
  }, [rows]);

  const calendario = useMemo(() => {
    const m = new Map<string, { dia: string; emitir: number; emitidas: number }>();
    rows.forEach(({ c }) => {
      if (!c.nf_prevista) return;
      const d = c.nf_prevista.slice(8, 10);
      const r = m.get(d) ?? { dia: d, emitir: 0, emitidas: 0 };
      if (c.nf_emitida_em) r.emitidas++; else r.emitir++;
      m.set(d, r);
    });
    return Array.from(m.values()).sort((a, b) => a.dia.localeCompare(b.dia));
  }, [rows]);

  const gerar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("generate_billing_cycles", { _competencia: `${comp}-01` });
      if (error) throw new Error(error.message);
      return data as number;
    },
    onSuccess: (n) => { toast.success(n ? `${n} frente(s) adicionadas ao faturamento de ${compLabel(comp)}` : "Todas as frentes já estavam no mês"); qc.invalidateQueries({ queryKey: ["billing-cycles"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const setFilters = (f: PanelFilters) => navigate({ search: f });
  const fr = fronts.data ?? [];
  const opts = (vals: (string | null | undefined)[], label?: (v: string) => string) =>
    Array.from(new Set(vals.filter(Boolean) as string[])).sort().map((v) => ({ value: v, label: label ? label(v) : v }));

  const exportar = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`Faturamento ${comp}`);
    ws.columns = [
      { header: "Cliente", key: "cliente", width: 36 }, { header: "Frente", key: "frente", width: 32 }, { header: "Contrato", key: "contrato", width: 18 },
      { header: "Empresa", key: "empresa", width: 12 }, { header: "Responsável", key: "resp", width: 14 }, { header: "Período", key: "periodo", width: 22 },
      { header: "BMM previsto", key: "bmmp", width: 13 }, { header: "BMM enviado", key: "bmme", width: 13 }, { header: "NF prevista", key: "nfp", width: 13 },
      { header: "NF emitida", key: "nfe", width: 13 }, { header: "Documento", key: "doc", width: 26 }, { header: "Valor faturado (R$)", key: "valor", width: 18 },
      { header: "Vencimento", key: "venc", width: 13 }, { header: "Pago em", key: "pago", width: 13 }, { header: "Status", key: "status", width: 34 },
    ];
    rows.forEach(({ c, f, st }) => ws.addRow({
      cliente: f.contracts?.contratada, frente: f.nome, contrato: f.contracts?.numero_contrato, empresa: normEmpresa(f.empresa_norauto), resp: f.responsavel,
      periodo: `${fmtData(c.periodo_inicio)} a ${fmtData(c.periodo_fim)}`, bmmp: fmtData(c.bmm_previsto), bmme: fmtData(c.bmm_enviado_em), nfp: fmtData(c.nf_prevista),
      nfe: fmtData(c.nf_emitida_em), doc: [c.documento_tipo, c.documento_numero].filter(Boolean).join(" "), valor: c.valor_faturado ?? null,
      venc: fmtData(c.vencimento), pago: fmtData(c.pago_em), status: st.label,
    }));
    ws.getRow(1).font = { bold: true };
    ws.getColumn("valor").numFmt = '"R$" #,##0.00';
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Faturamento" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `faturamento-${comp}.xlsx`; a.click(); URL.revokeObjectURL(url);
  };

  const err = fronts.error ?? cycles.error;

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo titulo="Faturamento" descricao={<>BMM, notas fiscais, vencimentos e recebimentos por frente · {compLabel(comp)}</>} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportar} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Exportar Excel</Button>
          {canGenerate && <Button size="sm" onClick={() => gerar.mutate()} disabled={gerar.isPending}><Plus className="mr-2 h-4 w-4" />Gerar mês {compLabel(comp)}</Button>}
        </div>
      </div>

      <PanelFilterBar
        value={{ ...search, competencia: comp }}
        onChange={setFilters}
        competencias={comps.map((c) => ({ value: c, label: compLabel(c) }))}
        empresas={opts(fr.map((f) => normEmpresa(f.empresa_norauto)), (v) => EMPRESA_LABEL[v] ?? v)}
        responsaveis={opts(fr.map((f) => f.responsavel))}
        clientes={opts(fr.map((f) => f.contracts?.contratada))}
      />

      {err && <QueryErrorCard error={err} onRetry={() => { fronts.refetch(); cycles.refetch(); }} />}

      <FaixaKpis id="routes-app-faturamento-tsx-236">
        <Kpi icon={FileText} label="Frentes no mês" value={String(k.total)} hint={`${k.emitidas} com NF emitida`} />
        <Kpi icon={CalendarClock} label="Emitir hoje ou amanhã" value={String(k.hojeAmanha)} hint="notas a emitir" tone="text-warning-foreground" />
        <Kpi icon={AlertTriangle} label="Atrasados" value={String(k.atrasados)} hint="BMM ou NF fora do prazo" tone="text-destructive" />
        <Kpi icon={CheckCircle2} label="NF no prazo" value={k.pctNoPrazo == null ? "—" : `${Math.round(k.pctNoPrazo * 100)}%`} hint="das notas emitidas" tone="text-success" />
        <Kpi icon={Receipt} label="Faturado no mês" value={brlCompact(k.faturado)} hint="valor das NFs registradas" />
        <Kpi icon={Wallet} label="Recebido no mês" value={brlCompact(k.recebido)} hint="pagamentos registrados" tone="text-success" />
        <Kpi icon={Clock} label="A receber" value={brlCompact(k.aReceber)} hint="todas as NFs em aberto" />
        <Kpi icon={AlertTriangle} label="Vencido" value={brlCompact(k.vencido)} hint="pagamentos em atraso" tone="text-destructive" />
      </FaixaKpis>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <h2 className="font-display text-base font-semibold">Quantas NFs vencem em cada data? (NFs)</h2>
          <p className="text-xs text-muted-foreground">Notas previstas por dia do mês</p>
          <div className="mt-2 h-56">
            {calendario.length === 0 ? <Empty /> : (
              <ChartScroller count={calendario.length} perItem={28} mobileHeight={200} className="h-full"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={calendario}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="dia" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={24} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="emitidas" name="Emitidas" stackId="a" fill="var(--primary)" />
                  <Bar dataKey="emitir" name="A emitir" stackId="a" fill="var(--warning)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer></ChartScroller>
            )}
          </div>
        </Card>
        <Card className="p-4">
          <h2 className="font-display text-base font-semibold">Contas a receber</h2>
          <p className="text-xs text-muted-foreground">NFs emitidas e não pagas, por atraso</p>
          <div className="mt-2 h-56">
            {k.aReceber === 0 ? <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">Nenhuma NF em aberto com valor registrado. Informe o valor ao registrar a NF para acompanhar o que falta receber.</div> : (
            <ChartScroller count={0} minWidth={380} mobileHeight={200} className="h-full"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={receber} layout="vertical" margin={{ left: 8 }}>
                <XAxis type="number" tickFormatter={(v) => brlCompact(v)} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="faixa" width={110} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Bar dataKey="valor" name="Valor" radius={[0, 4, 4, 0]}>
                  {receber.map((r) => <Cell key={r.key} fill={r.key === "a_vencer" ? "var(--success)" : r.key === "ate_30" ? "var(--warning)" : "var(--destructive)"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer></ChartScroller>
            )}
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="font-display text-base font-semibold">Quem está com faturamento em dia? (ciclos)</h2>
        <div className="mt-2 h-56">
          {porResp.length === 0 ? <Empty /> : (
            <ChartScroller count={porResp.length} perItem={88} mobileHeight={200} className="h-full"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={porResp}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="resp" tick={{ fontSize: 11 }} interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={24} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="noPrazo" name="No prazo" stackId="a" fill="var(--success)" />
                <Bar dataKey="atrasado" name="Com atraso" stackId="a" fill="var(--destructive)" />
                <Bar dataKey="pendente" name="Pendente" stackId="a" fill="var(--muted-foreground)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer></ChartScroller>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="p-4">
          <h2 className="font-display text-base font-semibold">Controle do mês ({rows.length})</h2>
          {rows.length === 0 && !cycles.isLoading && (
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhuma frente neste mês. {canGenerate ? `Use "Gerar mês ${compLabel(comp)}" para criar as datas de todas as frentes ativas.` : ""}
            </p>
          )}
        </div>
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  {["Cliente / frente", "Resp.", "Período", "BMM", "NF", "Documento", "Valor", "Vencimento", "Status", ""].map((h) => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ c, f, st }) => (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <Link to="/contratos/$id" params={{ id: f.contract_id }} className="font-medium hover:underline">{f.contracts?.contratada ?? f.nome}</Link>
                      <div className="text-xs text-muted-foreground">{f.nome} · {f.codigo_sistema ?? f.contracts?.numero_contrato}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{f.responsavel ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtData(c.periodo_inicio)} – {fmtData(c.periodo_fim)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{c.bmm_enviado_em ? <span className="text-success">✓ {fmtData(c.bmm_enviado_em)}</span> : fmtData(c.bmm_previsto)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{c.nf_emitida_em ? <span className="text-success">✓ {fmtData(c.nf_emitida_em)}</span> : fmtData(c.nf_prevista)}</td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-xs" title={c.documento_numero ?? ""}>{[c.documento_tipo, c.documento_numero].filter(Boolean).join(" ") || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{c.valor_faturado != null ? brl(c.valor_faturado, 2) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{c.pago_em ? <span className="text-success">Pago {fmtData(c.pago_em)}</span> : fmtData(c.vencimento)}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[st.tone]}`}>{st.label}</span></td>
                    <td className="px-3 py-2 text-right">{canEdit && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEdit({ cycle: c, front: f })}>Registrar</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {edit && <CycleDialog cycle={edit.cycle} front={edit.front} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone = "text-primary" }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint: string; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">{label}</span><Icon className={`h-4 w-4 ${tone}`} /></div>
      <div className="mt-2 font-display text-2xl font-semibold">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
    </Card>
  );
}

function Empty() { return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Sem dados neste mês</div>; }

function CycleDialog({ cycle, front, onClose }: { cycle: Cycle; front: Front; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    bmm_enviado_em: cycle.bmm_enviado_em ?? "",
    nf_emitida_em: cycle.nf_emitida_em ?? "",
    documento_tipo: cycle.documento_tipo ?? front.tipo_documento ?? "",
    documento_numero: cycle.documento_numero ?? "",
    valor_faturado: cycle.valor_faturado != null ? String(cycle.valor_faturado) : "",
    enviado_cliente_em: cycle.enviado_cliente_em ?? "",
    pago_em: cycle.pago_em ?? "",
    valor_pago: cycle.valor_pago != null ? String(cycle.valor_pago) : "",
    atraso_cliente: cycle.atraso_cliente,
    observacoes: cycle.observacoes ?? "",
  });
  const save = useMutation({
    mutationFn: async () => {
      const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
      const valor = num(f.valor_faturado);
      if (f.pago_em && !f.nf_emitida_em) throw new Error("Registre a emissão da NF antes do pagamento.");
      if (f.nf_emitida_em && f.bmm_enviado_em && f.nf_emitida_em < f.bmm_enviado_em && !f.observacoes) throw new Error("A NF ficou antes do envio do BMM. Confira as datas ou explique nas observações.");
      if (valor != null && (Number.isNaN(valor) || valor < 0)) throw new Error("Valor faturado inválido.");
      const { error } = await supabase.from("billing_cycles").update({
        bmm_enviado_em: f.bmm_enviado_em || null,
        nf_emitida_em: f.nf_emitida_em || null,
        documento_tipo: f.documento_tipo || null,
        documento_numero: f.documento_numero || null,
        valor_faturado: valor,
        enviado_cliente_em: f.enviado_cliente_em || null,
        vencimento: f.nf_emitida_em ? vencimentoDe(f.nf_emitida_em, front.prazo_vencimento_dias) : cycle.vencimento,
        pago_em: f.pago_em || null,
        valor_pago: num(f.valor_pago) ?? (f.pago_em ? valor : null),
        atraso_cliente: f.atraso_cliente,
        observacoes: f.observacoes || null,
      }).eq("id", cycle.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Faturamento atualizado"); qc.invalidateQueries({ queryKey: ["billing-cycles"] }); qc.invalidateQueries({ queryKey: ["notif-counts"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const field = (k: keyof typeof f, label: string, type = "text") => (
    <div>
      <Label htmlFor={`cyc-${k}`} className="text-xs">{label}</Label>
      <Input id={`cyc-${k}`} type={type} value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{front.contracts?.contratada} · {front.nome}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-1 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground sm:grid-cols-2">
          <span>Período: {fmtData(cycle.periodo_inicio)} a {fmtData(cycle.periodo_fim)} ({front.periodo_corte ?? "—"})</span>
          <span>BMM previsto: {fmtData(cycle.bmm_previsto)} · NF prevista: {fmtData(cycle.nf_prevista)}</span>
          <span>Vencimento: {front.prazo_vencimento_dias} dias após emissão · {front.forma_pagamento ?? "—"}</span>
          <span>Impostos: {front.impostos ?? "—"} · Notas: {front.qtd_notas ?? "—"}</span>
          {front.precisa_pedido && <span className="sm:col-span-2">Pedido: {front.precisa_pedido}</span>}
        </div>
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          {field("bmm_enviado_em", "BMM enviado em", "date")}
          {field("nf_emitida_em", "NF emitida em", "date")}
          {field("documento_tipo", "Tipo (NF, FAT, CTE)")}
          {field("documento_numero", "Número(s) do documento")}
          {field("valor_faturado", "Valor faturado (R$)")}
          {field("enviado_cliente_em", "Enviado ao cliente em", "date")}
          {field("pago_em", "Pago em", "date")}
          {field("valor_pago", "Valor recebido (R$)")}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={f.atraso_cliente} onCheckedChange={(v) => setF({ ...f, atraso_cliente: v === true })} />
            Atraso por conta do cliente (pedido, aprovação do BMM, etc.)
          </label>
          <div className="sm:col-span-2">{field("observacoes", "Observações")}</div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>Salvar</Button>
          </div>
        </form>
      </PainelLateralContent>
    </Dialog>
  );
}
