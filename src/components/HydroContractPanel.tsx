import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { NativeSelect } from "@/components/ui/native-select";
import { ClientLogo, ClientLogoUpload } from "@/components/ClientLogo";
import { useMemo, useState } from "react";
import { round3 } from "@/lib/round";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LineChart, Line, LabelList,
} from "recharts";
import { Wallet, TrendingUp, Activity, AlertTriangle, Calendar, CalendarClock, FileSpreadsheet, Building2, Filter } from "lucide-react";
import { compareQqp } from "@/lib/compare-qqp";
import { ChartScroller } from "@/components/ChartScroller";

/**
 * Painel institucional padrão Norauto — aplicado a TODOS os contratos.
 * Paleta fiel ao identidade Norauto (azul marinho + amarelo).
 */

const HYDRO = {
  red: "var(--primary)",
  redDark: "var(--sidebar)",
  redSoft: "var(--secondary)",
  teal: "var(--attention)",
  tealDark: "var(--attention)",
  sand: "var(--muted)",
  sandDark: "var(--border)",
  graphite: "var(--foreground)",
  ink: "var(--card-foreground)",
  mute: "var(--muted-foreground)",
  gold: "var(--gold)",
};

const PIE_COLORS = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)", "var(--color-chart-4)", "var(--color-chart-5)"];

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const fmtCompact = (n: number) => {
  const num = (v: number, d: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (n >= 1_000_000) return `R$ ${num(n / 1_000_000, 2)} Mi`;
  if (n >= 1_000) return `R$ ${num(n / 1_000, 0)} Mil`;
  return `R$ ${num(n, 0)}`;
};
// Quantidades podem vir fracionárias (horas, km). Para contagem agregada de "itens",
// arredondamos para inteiro antes de aplicar separador de milhar pt-BR — caso
// contrário "40127.244" vira "40.127,244" e parece um número com decimais.
const fmtQtd = (n: number) => Math.round(Number(n) || 0).toLocaleString("pt-BR");
const truncate = (s: string, n: number) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s ?? "");

type ExecAggT = Record<string, { qtd: number; valor: number; qtdGlosa: number; valorGlosa: number }>;

export function HydroContractPanel({
  contract, qqp, ccs, measurements, execAgg,
}: { contract: any; qqp: any[]; ccs: any[]; measurements: any[]; execAgg: ExecAggT }) {
  const allMeasIds = measurements.map((m) => m.id);

  // ===== Filtros padrão Norauto: Ano · Mês · GS · Descrição Linha =====
  const MESES = ["01","02","03","04","05","06","07","08","09","10","11","12"];
  const MES_LABEL: Record<string, string> = {
    "01":"Janeiro","02":"Fevereiro","03":"Março","04":"Abril","05":"Maio","06":"Junho",
    "07":"Julho","08":"Agosto","09":"Setembro","10":"Outubro","11":"Novembro","12":"Dezembro",
  };
  const MES_ABREV: Record<string, string> = {
    JAN:"01", FEV:"02", MAR:"03", ABR:"04", MAI:"05", JUN:"06",
    JUL:"07", AGO:"08", SET:"09", OUT:"10", NOV:"11", DEZ:"12",
  };
  const parseComp = (c: string) => {
    // Aceita "YYYY-MM", "YYYY/MM", "MM/YYYY", "MMM/YYYY", "MMMYYYY"
    if (!c) return { ano: "", mes: "" };
    const s = String(c).trim().toUpperCase();
    let m = s.match(/^(\d{4})[-/](\d{1,2})/);
    if (m) return { ano: m[1], mes: m[2].padStart(2, "0") };
    m = s.match(/^(\d{1,2})[-/](\d{4})/);
    if (m) return { ano: m[2], mes: m[1].padStart(2, "0") };
    m = s.match(/^([A-ZÇ]{3})[\/-]?(\d{4})$/);
    if (m && MES_ABREV[m[1]]) return { ano: m[2], mes: MES_ABREV[m[1]] };
    return { ano: "", mes: "" };
  };


  const [fAno, setFAno] = useState<string>("all");
  const [fMes, setFMes] = useState<string>("all");
  const [fGs, setFGs] = useState<string>("all");
  const [fLinha, setFLinha] = useState<string>("all");

  // Helper: pagina queries para contornar o limite default de 1000 linhas do Supabase.
  async function fetchAllIn<T = any>(
    table: string,
    select: string,
    column: string,
    values: string[],
  ): Promise<T[]> {
    const out: T[] = [];
    const PAGE = 1000;
    let from = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await (supabase as any)
        .from(table)
        .select(select)
        .in(column, values)
        .range(from, from + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as T[];
      out.push(...rows);
      if (rows.length < PAGE) break;
      from += PAGE;
    }
    return out;
  }

  // ===== Dados crus =====
  const { data: itemRows = [] } = useQuery({
    queryKey: ["hydro-items", contract.id, allMeasIds.join(",")],
    enabled: allMeasIds.length > 0,
    queryFn: async () => fetchAllIn(
      "measurement_items",
      "measurement_id,qqp_item_id,quantidade,valor,quantidade_glosa,valor_glosa",
      "measurement_id",
      allMeasIds,
    ),
  });

  const { data: allAllocs = [] } = useQuery({
    queryKey: ["hydro-allocs", contract.id, allMeasIds.join(",")],
    enabled: allMeasIds.length > 0,
    queryFn: async () => fetchAllIn(
      "allocations",
      "measurement_id,cost_center_codigo,cost_center_descricao,subtotal,qqp_item_id",
      "measurement_id",
      allMeasIds,
    ),
  });

  // Despesas reembolsáveis por medição — descontadas do valor_liquido no fallback
  // do gráfico "Gastos com Serviços" para garantir que despesas nunca apareçam como serviço.
  const { data: despesasPorMeas } = useQuery<Map<string, number>>({
    queryKey: ["hydro-despesas", contract.id, allMeasIds.join(",")],
    enabled: allMeasIds.length > 0,
    queryFn: async () => {
      const data = await fetchAllIn<any>(
        "expense_records",
        "measurement_id,valor",
        "measurement_id",
        allMeasIds,
      );
      const out = new Map<string, number>();
      data.forEach((r: any) => {
        out.set(r.measurement_id, (out.get(r.measurement_id) ?? 0) + Number(r.valor || 0));
      });
      return out;
    },
  });

  const ccIndex = useMemo(() => new Map(ccs.map((c) => [c.codigo, c])), [ccs]);
  const gsOf = (codigo: string) => ccIndex.get(codigo)?.gg || "Não classificado";

  // ===== Opções dos filtros, reconhecidas a partir dos dados reais =====
  const anosDisponiveis = useMemo(() => {
    const set = new Set<string>();
    measurements.forEach((m) => { const { ano } = parseComp(m.competencia); if (ano) set.add(ano); });
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [measurements]);

  const mesesDisponiveis = useMemo(() => {
    const set = new Set<string>();
    measurements.forEach((m) => {
      const { ano, mes } = parseComp(m.competencia);
      if (!mes) return;
      if (fAno !== "all" && ano !== fAno) return;
      set.add(mes);
    });
    return [...set].sort();
  }, [measurements, fAno]);

  const gsOptions = useMemo(() => {
    const set = new Set<string>();
    allAllocs.forEach((a: any) => set.add(gsOf(a.cost_center_codigo)));
    if (set.size === 0) ccs.forEach((c) => { if (c.gg) set.add(c.gg); });
    return [...set].sort();
  }, [allAllocs, ccs, ccIndex]);

  const linhasComItens = useMemo(() => {
    const set = new Set<string>();
    itemRows.forEach((r: any) => { if (r.qqp_item_id) set.add(r.qqp_item_id); });
    return set;
  }, [itemRows]);
  const linhaOptions = useMemo(
    () => [...qqp]
      .filter((q) => linhasComItens.size === 0 || linhasComItens.has(q.id))
      .sort((a, b) => compareQqp(String(a.linha), String(b.linha))),
    [qqp, linhasComItens],
  );

  // ===== Cross-filtering: cada filtro restringe o conjunto de measurements =====
  const measIdsByGs = useMemo(() => {
    if (fGs === "all") return null;
    const ids = new Set<string>();
    allAllocs.forEach((a: any) => { if (gsOf(a.cost_center_codigo) === fGs) ids.add(a.measurement_id); });
    return ids;
  }, [allAllocs, fGs, ccIndex]);

  const measIdsByLinha = useMemo(() => {
    if (fLinha === "all") return null;
    const ids = new Set<string>();
    itemRows.forEach((r: any) => { if (r.qqp_item_id === fLinha) ids.add(r.measurement_id); });
    return ids;
  }, [itemRows, fLinha]);

  const measFiltered = useMemo(() => measurements.filter((m) => {
    const { ano, mes } = parseComp(m.competencia);
    if (fAno !== "all" && ano !== fAno) return false;
    if (fMes !== "all" && mes !== fMes) return false;
    if (measIdsByGs && !measIdsByGs.has(m.id)) return false;
    if (measIdsByLinha && !measIdsByLinha.has(m.id)) return false;
    return true;
  }), [measurements, fAno, fMes, measIdsByGs, measIdsByLinha]);
  const measFilteredIds = useMemo(() => new Set(measFiltered.map((m) => m.id)), [measFiltered]);
  const hasTimeFilter = fAno !== "all" || fMes !== "all";

  const execAggFiltered: ExecAggT = useMemo(() => {
    const acc: ExecAggT = {};
    for (const r of itemRows as any[]) {
      if (!measFilteredIds.has(r.measurement_id)) continue;
      if (fLinha !== "all" && r.qqp_item_id !== fLinha) continue;
      const k = r.qqp_item_id as string;
      const a = acc[k] ?? { qtd: 0, valor: 0, qtdGlosa: 0, valorGlosa: 0 };
      a.qtd += Number(r.quantidade); a.valor += Number(r.valor);
      a.qtdGlosa += Number(r.quantidade_glosa); a.valorGlosa += Number(r.valor_glosa);
      acc[k] = a;
    }
    return acc;
  }, [itemRows, measFilteredIds, fLinha]);

  const allocs = useMemo(() => allAllocs.filter((a: any) => {
    if (!measFilteredIds.has(a.measurement_id)) return false;
    if (fLinha !== "all" && a.qqp_item_id && a.qqp_item_id !== fLinha) return false;
    if (fGs !== "all" && gsOf(a.cost_center_codigo) !== fGs) return false;
    return true;
  }), [allAllocs, measFilteredIds, fLinha, fGs, ccIndex]);

  const filtroAtivo = hasTimeFilter || fGs !== "all" || fLinha !== "all";

  // ====== Métricas financeiras ======
  const valorContrato = round3(qqp.reduce((s, q) => s + round3(Number(q.quantidade_contratada || 0) * Number(q.preco_unitario || 0)), 0));
  const valorAditivo = round3(qqp.reduce((s, q) => {
    const puA = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : Number(q.preco_unitario || 0);
    return s + round3(Number(q.quantidade_aditivo || 0) * puA);
  }, 0));
  const valorTotal = round3(valorContrato + valorAditivo);
  const valorExecutado = round3(Object.values(execAggFiltered).reduce((s, e) => s + e.valor, 0));
  const valorGlosa = round3(Object.values(execAggFiltered).reduce((s, e) => s + e.valorGlosa, 0));
  const pctExec = valorTotal > 0 ? (valorExecutado / valorTotal) * 100 : 0;
  const saldo = Math.max(0, round3(valorTotal - valorExecutado));

  const medsAprovadas = measFiltered.filter((m) => m.status === "aprovado").length;
  const medsPendentes = measFiltered.filter((m) => !["aprovado", "rejeitado"].includes(m.status)).length;

  // Vigência
  const safeDate = (d: any) => { if (!d) return null; const x = new Date(d); return isNaN(x.getTime()) ? null : x; };
  const fmtDate = (d: Date | null) => d ? d.toLocaleDateString("pt-BR") : "—";
  const inicio = safeDate(contract.data_inicio);
  const venc = safeDate(contract.data_vencimento);
  const hoje = new Date();
  const diasRestantes = venc ? Math.round((venc.getTime() - hoje.getTime()) / 86400000) : null;
  const duracao = inicio && venc ? Math.round((venc.getTime() - inicio.getTime()) / 86400000) : null;
  const decorridos = inicio ? Math.max(0, Math.round((hoje.getTime() - inicio.getTime()) / 86400000)) : null;
  const pctTempo = duracao && duracao > 0 && decorridos !== null ? Math.min(100, (decorridos / duracao) * 100) : 0;

  // ====== Análise consolidada por LINHA QQP (donut) ======
  // Itera sobre TODOS os itens executados (execAggFiltered) e resolve label via qqp,
  // garantindo que itens sem match no QQP também sejam contabilizados.
  const qqpById = new Map(qqp.map((q) => [q.id, q]));
  const linhaTotals = new Map<string, { valor: number; qtd: number }>();
  Object.entries(execAggFiltered).forEach(([qid, ex]) => {
    if (!ex || ex.valor <= 0) return;
    const q = qqpById.get(qid);
    const label = q?.descricao || q?.linha || "Sem classificação QQP";
    const prev = linhaTotals.get(label) ?? { valor: 0, qtd: 0 };
    prev.valor += ex.valor;
    prev.qtd += ex.qtd;
    linhaTotals.set(label, prev);
  });
  const sortedLinhas = [...linhaTotals.entries()].sort((a, b) => b[1].valor - a[1].valor);
  const top = sortedLinhas.slice(0, 10);
  const restoValor = sortedLinhas.slice(10).reduce((s, [, v]) => s + v.valor, 0);
  const restoQtd = sortedLinhas.slice(10).reduce((s, [, v]) => s + v.qtd, 0);
  const donutData = [
    ...top.map(([name, v]) => ({ name, value: v.valor, qtd: v.qtd })),
    ...(restoValor > 0 ? [{ name: "Outros", value: restoValor, qtd: restoQtd }] : []),
  ];
  const donutTotal = donutData.reduce((s, d) => s + d.value, 0);
  const donutQtdTotal = donutData.reduce((s, d) => s + d.qtd, 0);

  // ====== Evolução mensal — respeita filtros (GS/Linha via items+allocs) ======
  // Ordena cronologicamente pelo ano+mês parseado da competência (mais robusto que
  // confiar em periodo_inicio, que pode estar nulo ou em formato inconsistente).
  const ordered = [...measFiltered].sort((a, b) => {
    const pa = parseComp(String(a.competencia));
    const pb = parseComp(String(b.competencia));
    const ka = `${pa.ano}-${pa.mes}`;
    const kb = `${pb.ano}-${pb.mes}`;
    if (ka !== kb) return ka.localeCompare(kb);
    return String(a.periodo_inicio ?? "").localeCompare(String(b.periodo_inicio ?? ""));
  });
  const valorPorMeas = new Map<string, number>();
  const qtdPorMeas = new Map<string, number>();
  if (fGs !== "all") {
    allocs.forEach((a: any) => {
      valorPorMeas.set(a.measurement_id, (valorPorMeas.get(a.measurement_id) ?? 0) + Number(a.subtotal || 0));
      qtdPorMeas.set(a.measurement_id, (qtdPorMeas.get(a.measurement_id) ?? 0) + 1);
    });
  } else {
    (itemRows as any[]).forEach((r) => {
      if (!measFilteredIds.has(r.measurement_id)) return;
      if (fLinha !== "all" && r.qqp_item_id !== fLinha) return;
      const liq = Number(r.valor || 0) - Number(r.valor_glosa || 0);
      valorPorMeas.set(r.measurement_id, (valorPorMeas.get(r.measurement_id) ?? 0) + liq);
      // Conta nº de linhas/lançamentos, não a soma de quantidades (horas/km).
      qtdPorMeas.set(r.measurement_id, (qtdPorMeas.get(r.measurement_id) ?? 0) + 1);
    });
    // Fallback: medição sem itens importados → usa valor_liquido descontando
    // despesas reembolsáveis (que NÃO são serviços).
    ordered.forEach((m) => {
      if (!valorPorMeas.has(m.id)) {
        const desp = despesasPorMeas?.get(m.id) ?? 0;
        const servicos = Math.max(0, Number(m.valor_liquido || 0) - desp);
        valorPorMeas.set(m.id, servicos);
      }
    });
  }
  const fmtCompet = (c: string) => {
    const { ano, mes } = parseComp(String(c || ""));
    if (!ano || !mes) return String(c || "").slice(0, 7);
    const meses = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
    return `${meses[Number(mes) - 1] ?? mes}/${ano.slice(2)}`;
  };

  // Soma serviços + despesas reembolsáveis = TOTAL lançado na medição.
  const evolution = ordered.map((m) => {
    const servicos = valorPorMeas.get(m.id) ?? 0;
    const despesas = despesasPorMeas?.get(m.id) ?? 0;
    return {
      name: fmtCompet(String(m.competencia)),
      competencia: m.competencia,
      Valor: servicos + despesas,
      Qtd: qtdPorMeas.get(m.id) ?? 0,
    };
  });


  // ====== Despesas por GA - Gerência de Área (top 12) — via cost_centers.ga ======
  
  const ccTotals = new Map<string, { label: string; total: number; qtd: number }>();
  allocs.forEach((a: any) => {
    const cc = ccIndex.get(a.cost_center_codigo);
    const key = (cc?.ga && String(cc.ga).trim()) || "Não classificado";
    const prev = ccTotals.get(key) ?? { label: key, total: 0, qtd: 0 };
    prev.total += Number(a.subtotal || 0);
    prev.qtd += 1;
    ccTotals.set(key, prev);
  });
  const ccBars = [...ccTotals.values()].sort((a, b) => b.total - a.total).slice(0, 12);

  // ====== Despesas por GS (Gerência Sênior) — via cost_centers.gg ======
  
  const gsTotals = new Map<string, { total: number; qtd: number }>();
  allocs.forEach((a: any) => {
    const cc = ccIndex.get(a.cost_center_codigo);
    const gs = cc?.gg || "Não classificado";
    const prev = gsTotals.get(gs) ?? { total: 0, qtd: 0 };
    prev.total += Number(a.subtotal || 0);
    prev.qtd += 1;
    gsTotals.set(gs, prev);
  });
  const gsBars = [...gsTotals.entries()]
    .map(([name, v]) => ({ name, total: v.total, qtd: v.qtd }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 12);

  return (
    <div className="hydro-panel space-y-5">
      {/* ===== Banner Hydro ===== */}
      <div
        className="relative overflow-hidden rounded-xl border"
        style={{ background: HYDRO.sand, borderColor: HYDRO.sandDark }}
      >
        <div className="absolute inset-y-0 left-0 w-3" style={{ background: HYDRO.red }} />
        <div className="flex flex-wrap items-center gap-4 px-6 py-4 pl-9">
          <HydroLogo />
          <div className="min-w-0 flex-1">
            <div className="text-2xs font-semibold uppercase tracking-[0.18em]" style={{ color: HYDRO.red }}>
              Norauto · Painel de Contrato
            </div>
            <h2 className="font-display text-2xl font-bold leading-tight" style={{ color: HYDRO.graphite }}>
              {contract.contratada}
            </h2>
            <div className="mt-0.5 text-xs" style={{ color: HYDRO.mute }}>
              Contrato {contract.numero_contrato} · SAP {contract.cod_sap}
              {contract.objeto ? ` · ${contract.objeto}` : ""}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1 rounded-lg bg-background px-3 py-2">
            <ClientLogo cnpj={contract.cnpj} nome={contract.contratada} className="h-12 max-w-[160px]" />
            <ClientLogoUpload cnpj={contract.cnpj} nome={contract.contratada} />
          </div>
          <div className="text-right">
            <div className="text-3xs font-semibold uppercase tracking-wider" style={{ color: HYDRO.mute }}>
              {filtroAtivo ? "Executado no filtro" : "Valor Total Contratado"}
            </div>
            <div className="font-display text-2xl font-bold" style={{ color: HYDRO.red }}>
              {filtroAtivo ? fmt(valorExecutado) : fmt(valorTotal)}
            </div>
            <div className="text-3xs" style={{ color: HYDRO.mute }}>
              {filtroAtivo
                ? `${measFiltered.length} medição(ões) no recorte`
                : (valorAditivo > 0 ? `Incl. ${fmt(valorAditivo)} de aditivo` : "Sem aditivos")}
            </div>
          </div>
        </div>

        {/* ===== Barra de filtros padrão Norauto ===== */}
        <div className="border-t px-6 py-3 pl-9" style={{ borderColor: HYDRO.sandDark, background: "var(--muted)" }}>
          <div className="mb-2 flex items-center gap-2">
            <Filter className="h-3.5 w-3.5" style={{ color: HYDRO.red }} />
            <span className="text-2xs font-semibold uppercase tracking-wider" style={{ color: HYDRO.red }}>
              Filtros do painel
            </span>
            {filtroAtivo && (
              <button
                type="button"
                onClick={() => { setFAno("all"); setFMes("all"); setFGs("all"); setFLinha("all"); }}
                className="ml-auto rounded-md px-2 py-1 text-2xs font-medium hover:opacity-80"
                style={{ color: HYDRO.red }}
              >
                Limpar filtros
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <HydroSelect label="Ano" value={fAno} onChange={setFAno}
              options={[{ v: "all", l: "Todos" }, ...anosDisponiveis.map((a) => ({ v: a, l: a }))]} />
            <HydroSelect label="Mês" value={fMes} onChange={setFMes}
              options={[{ v: "all", l: "Todos" }, ...mesesDisponiveis.map((m) => ({ v: m, l: `${m} · ${MES_LABEL[m]}` }))]} />
            <HydroSelect label="GS" value={fGs} onChange={setFGs}
              options={[{ v: "all", l: "Todos" }, ...gsOptions.map((g) => ({ v: g, l: g }))]} />
            <HydroSelect label="Descrição Linha" value={fLinha} onChange={setFLinha}
              options={[{ v: "all", l: "Todas" }, ...linhaOptions.map((q) => ({ v: q.id, l: `${q.linha} · ${q.descricao}` }))]} />
          </div>
          <div className="mt-2 text-2xs" style={{ color: HYDRO.mute }}>
            {filtroAtivo
              ? `Recorte: ${measFiltered.length} medição(ões) · ${fmt(valorExecutado)} executado`
              : `Visualizando todas as ${measurements.length} medição(ões) do contrato`}
          </div>
        </div>
      </div>

      {/* ===== KPIs Hydro ===== */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <HydroKpi icon={Wallet} label="Valor contratado" value={fmt(valorTotal)} hint={`${qqp.length} itens QQP`} color={HYDRO.red} />
        <HydroKpi icon={TrendingUp} label="Executado" value={fmt(valorExecutado)} hint={`${pctExec.toFixed(1)}% do contrato`} progress={pctExec} color={HYDRO.teal} />
        <HydroKpi icon={Activity} label="Saldo a executar" value={fmt(saldo)} hint={`${medsAprovadas} medições aprovadas`} color={HYDRO.gold} />
        <HydroKpi icon={AlertTriangle} label="Glosas aplicadas" value={fmt(valorGlosa)} hint={valorExecutado > 0 ? `${((valorGlosa / valorExecutado) * 100).toFixed(1)}% do executado` : "—"} color={valorGlosa > 0 ? HYDRO.redDark : HYDRO.mute} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <HydroKpi icon={Calendar} label="Vigência" value={`${fmtDate(inicio)} → ${fmtDate(venc)}`} hint={pctTempo ? `${pctTempo.toFixed(0)}% do prazo decorrido` : "—"} progress={pctTempo} small color={HYDRO.ink} />
        <HydroKpi icon={CalendarClock} label="Vencimento" value={diasRestantes === null ? fmtDate(venc) : diasRestantes < 0 ? `Vencido há ${Math.abs(diasRestantes)}d` : `Faltam ${diasRestantes}d`} hint={fmtDate(venc)} small color={diasRestantes !== null && diasRestantes <= 60 ? HYDRO.red : HYDRO.ink} />
        <HydroKpi icon={FileSpreadsheet} label="Medições pendentes" value={String(medsPendentes)} hint={`${measurements.length} no total`} small color={HYDRO.teal} />
        <HydroKpi icon={Building2} label="Centros de Custo" value={String(ccTotals.size || ccs.length)} hint={`${gsTotals.size} gerência(s) sênior`} small color={HYDRO.ink} />
      </div>

      {/* ===== Análise Consolidada (Donut) ===== */}
      <ChartCard title="Análise Consolidada de Despesas por Linha QQP" subtitle={`${donutData.length} linha(s) · ${fmtQtd(donutQtdTotal)} itens · ${fmt(donutTotal)}`}>
        {donutData.length === 0 ? (
          <EmptyChart label="Sem execução registrada" />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[320px_1fr] xl:grid-cols-[400px_1fr] 2xl:grid-cols-[460px_1fr]">
            <div className="relative h-80 xl:h-96 2xl:h-[28rem]">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={donutData} dataKey="value" nameKey="name" innerRadius="46%" outerRadius="78%" paddingAngle={2}>
                    {donutData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmt(v)} contentStyle={{ fontSize: 14, borderColor: HYDRO.sandDark }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="font-display text-3xl font-bold leading-none xl:text-4xl 2xl:text-5xl" style={{ color: HYDRO.red }}>{fmtCompact(donutTotal)}</div>
                <div className="mt-1.5 text-xs uppercase tracking-wider xl:text-sm" style={{ color: HYDRO.mute }}>Total Executado</div>
                <div className="mt-1 text-xs font-semibold xl:text-sm" style={{ color: HYDRO.graphite }}>{fmtQtd(donutQtdTotal)} itens</div>
              </div>
            </div>
            <div className="space-y-2.5 self-center overflow-hidden xl:space-y-3">
              {donutData.map((d, i) => {
                const pct = donutTotal > 0 ? (d.value / donutTotal) * 100 : 0;
                return (
                  <div key={i} className="flex items-center gap-2 text-sm xl:text-base">
                    <span className="h-3.5 w-3.5 shrink-0 rounded-sm" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="flex-1 truncate font-medium" style={{ color: HYDRO.ink }} title={d.name}>{d.name}</span>
                    <span className="w-24 shrink-0 text-right font-mono tabular-nums xl:w-28" style={{ color: HYDRO.mute }}>{fmtQtd(d.qtd)} un</span>
                    <span className="w-16 shrink-0 text-right font-mono tabular-nums" style={{ color: HYDRO.mute }}>{pct.toFixed(1)}%</span>
                    <span className="w-32 shrink-0 text-right font-mono font-semibold tabular-nums xl:w-36" style={{ color: HYDRO.graphite }}>{fmt(d.value)}</span>
                  </div>
                );
              })}
              <div className="mt-2 flex items-center gap-2 border-t pt-2 text-sm xl:text-base" style={{ borderColor: HYDRO.sandDark }}>
                <span className="flex-1 text-xs font-semibold uppercase tracking-wider xl:text-sm" style={{ color: HYDRO.mute }}>Total</span>
                <span className="w-24 shrink-0 text-right font-mono font-semibold tabular-nums xl:w-28" style={{ color: HYDRO.graphite }}>{fmtQtd(donutQtdTotal)} un</span>
                <span className="w-16 shrink-0" />
                <span className="w-32 shrink-0 text-right font-mono font-bold tabular-nums xl:w-36" style={{ color: HYDRO.red }}>{fmt(donutTotal)}</span>
              </div>
            </div>
          </div>
        )}
      </ChartCard>

      {/* ===== Evolução mensal (full width, larger) ===== */}
      <ChartCard title="Evolução Mensal — Total da Medição" subtitle={`${evolution.length} medição(ões) · ${fmtQtd(evolution.reduce((s, e) => s + e.Qtd, 0))} itens · ${fmt(evolution.reduce((s, e) => s + e.Valor, 0))}`}>
        {evolution.length === 0 ? <EmptyChart label="Nenhuma medição" /> : (
          <ChartScroller count={evolution.length} perItem={64} className="h-80 xl:h-[26rem] 2xl:h-[32rem]" mobileHeight={300}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={evolution} margin={{ top: 18, right: 12, left: -4, bottom: 8 }} barCategoryGap="8%">
                <CartesianGrid strokeDasharray="3 3" stroke={HYDRO.sandDark} vertical={false} />
                <XAxis dataKey="name" fontSize={12} interval={0} height={32} stroke={HYDRO.mute} tickMargin={6} />
                <YAxis fontSize={12} stroke={HYDRO.mute} tickFormatter={(v) => fmtCompact(v)} width={56} />
                <Tooltip
                  formatter={(v: number, n: string) => n === "Qtd" ? `${fmtQtd(Number(v))} un` : fmt(Number(v))}
                  contentStyle={{ fontSize: 14, borderColor: HYDRO.sandDark }}
                />
                <Bar dataKey="Valor" radius={[4, 4, 0, 0]}>
                  {evolution.map((e, i) => (
                    <Cell key={i} fill={hasTimeFilter && parseComp(e.competencia).ano === fAno && (fMes === "all" || parseComp(e.competencia).mes === fMes) ? HYDRO.teal : HYDRO.red} />
                  ))}
                  <LabelList dataKey="Valor" position="top" formatter={(v: number) => fmtCompact(Number(v))} style={{ fontSize: 12, fill: HYDRO.graphite, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartScroller>
        )}
      </ChartCard>

      {/* ===== Por GS ===== */}
      <ChartCard title="Despesas Totais por Gerência Sênior (GS)" subtitle={`${gsBars.length} GS · ${gsBars.reduce((s, g) => s + g.qtd, 0).toLocaleString("pt-BR")} rateios · ${fmt(gsBars.reduce((s, g) => s + g.total, 0))}`}>
        {gsBars.length === 0 ? <EmptyChart label="Sem rateio em centros de custo" /> : (
          <ChartScroller count={gsBars.length} perItem={72} className="h-80 xl:h-[26rem] 2xl:h-[32rem]" mobileHeight={300}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gsBars} margin={{ top: 18, right: 12, left: -4, bottom: 8 }} barCategoryGap="8%">
                <CartesianGrid strokeDasharray="3 3" stroke={HYDRO.sandDark} vertical={false} />
                <XAxis dataKey="name" fontSize={11} interval={0} height={40} stroke={HYDRO.mute} tickMargin={6}
                  tickFormatter={(v: string) => truncate(v, 10)} />

                <YAxis fontSize={12} stroke={HYDRO.mute} tickFormatter={(v) => fmtCompact(v)} width={56} />
                <Tooltip
                  formatter={(v: number, n: string) => n === "qtd" ? `${Number(v).toLocaleString("pt-BR")} rateios` : fmt(Number(v))}
                  labelFormatter={(l) => String(l)}
                  contentStyle={{ fontSize: 14, borderColor: HYDRO.sandDark }}
                />
                <Bar dataKey="total" name="Valor" fill={HYDRO.teal} radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="total" position="top" formatter={(v: number) => fmtCompact(Number(v))} style={{ fontSize: 12, fill: HYDRO.graphite, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartScroller>
        )}
      </ChartCard>

      {/* ===== Por GA - Gerência de Área ===== */}
      <ChartCard title="Valor Total por GA - Gerência de Área" subtitle={`Top ${ccBars.length} de ${ccTotals.size} GAs · ${ccBars.reduce((s, c) => s + c.qtd, 0).toLocaleString("pt-BR")} rateios · ${fmt(ccBars.reduce((s, c) => s + c.total, 0))}`}>
        {ccBars.length === 0 ? <EmptyChart label="Sem rateio registrado" /> : (
          <ChartScroller count={ccBars.length} perItem={72} className="h-80 xl:h-[26rem] 2xl:h-[32rem]" mobileHeight={300}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ccBars} margin={{ top: 18, right: 12, left: -4, bottom: 8 }} barCategoryGap="8%">
                <CartesianGrid strokeDasharray="3 3" stroke={HYDRO.sandDark} vertical={false} />
                <XAxis dataKey="label" fontSize={11} interval={0} height={40} stroke={HYDRO.mute} tickMargin={6}
                  tickFormatter={(v: string) => truncate(v, 10)} />

                <YAxis fontSize={12} stroke={HYDRO.mute} tickFormatter={(v) => fmtCompact(v)} width={56} />
                <Tooltip
                  formatter={(v: number, n: string) => n === "qtd" ? `${Number(v).toLocaleString("pt-BR")} rateios` : fmt(Number(v))}
                  contentStyle={{ fontSize: 14, borderColor: HYDRO.sandDark }}
                />
                <Bar dataKey="total" name="Valor" fill={HYDRO.red} radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="total" position="top" formatter={(v: number) => fmtCompact(Number(v))} style={{ fontSize: 12, fill: HYDRO.graphite, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartScroller>
        )}
      </ChartCard>
    </div>
  );
}

function HydroSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void;
  options: { v: string; l: string }[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-3xs font-semibold uppercase tracking-wider" style={{ color: HYDRO.graphite }}>{label}</span>
      <NativeSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border bg-card px-3 text-xs font-medium outline-none focus:ring-2"
        style={{ borderColor: HYDRO.sandDark, color: HYDRO.graphite }}
      >
        {options.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </NativeSelect>
    </label>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4 xl:p-6" style={{ background: "var(--card)", borderColor: HYDRO.sandDark }}>
      <div className="mb-3 flex items-center gap-2 xl:mb-4">
        <span className="h-5 w-1 rounded-sm xl:h-6" style={{ background: HYDRO.red }} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-semibold leading-tight xl:text-lg 2xl:text-xl" style={{ color: HYDRO.graphite }}>{title}</h3>
          {subtitle && <div className="mt-0.5 text-2xs font-medium uppercase tracking-wider xl:text-xs" style={{ color: HYDRO.mute }}>{subtitle}</div>}
        </div>
      </div>
      {children}
    </Card>
  );
}

function EmptyChart({ label }: { label: string }) {
  return <div className="flex h-48 items-center justify-center text-xs" style={{ color: HYDRO.mute }}>{label}</div>;
}

function HydroKpi({
  icon: Icon, label, value, hint, progress, color, small,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string; value: string; hint?: string; progress?: number; color: string; small?: boolean;
}) {
  return (
    <Card className="overflow-hidden p-4 xl:p-5" style={{ background: "var(--card)", borderColor: HYDRO.sandDark }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-2xs font-semibold uppercase tracking-wider xl:text-xs" style={{ color: HYDRO.mute }}>{label}</div>
          <div className={`mt-1 font-display font-bold leading-tight ${small ? "text-lg xl:text-xl 2xl:text-2xl" : "text-2xl xl:text-3xl 2xl:text-4xl"}`} style={{ color: HYDRO.graphite }}>
            {value}
          </div>
          {hint && <div className="mt-1 text-xs xl:text-sm" style={{ color: HYDRO.mute }}>{hint}</div>}
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md xl:h-12 xl:w-12" style={{ background: `${color}20`, color }}>
          <Icon className="h-5 w-5 xl:h-6 xl:w-6" />
        </div>
      </div>
      {progress !== undefined && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full" style={{ background: HYDRO.sandDark }}>
          <div className="h-full" style={{ width: `${Math.min(100, Math.max(0, progress))}%`, background: color }} />
        </div>
      )}
    </Card>
  );
}

function HydroLogo() {
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-background">
      <img src={logoNorauto.url} alt="Norauto" className="h-full w-full object-contain" />
    </div>
  );
}
