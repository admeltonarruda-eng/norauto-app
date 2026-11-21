import { pedirMotivo } from "@/components/Confirmar";
import { useMemo, useState } from "react";
import { Carregando } from "@/components/EstadosLista";
import { round3 } from "@/lib/round";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { changeMeasurementStatus } from "@/lib/measurement-flow";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Circle, AlertTriangle, Lock, Unlock, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const fmt = (n: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("pt-BR") : "—";

const STEPS: { key: string; label: string; stamp: string }[] = [
  { key: "rascunho", label: "Rascunho", stamp: "" },
  { key: "enviado_fornecedor", label: "Enviado pelo Fornecedor", stamp: "enviado_em" },
  { key: "em_validacao_fiscal", label: "Validação Fiscal", stamp: "validado_fiscal_em" },
  { key: "em_rateio_analista", label: "Rateio do Analista", stamp: "ratificado_analista_em" },
  { key: "aprovacao_gestor", label: "Aprovação do Gestor", stamp: "aprovado_gestor_em" },
  { key: "aprovado", label: "Aprovado / Fechado", stamp: "aprovado_gestor_em" },
];

const TOL = 0.01;
// Tolerância maior para somatórios com rateio (centavos de arredondamento por linha)
const TOL_RATEIO = 1.0;

export function MeasurementValidationPanel({ measurementId }: { measurementId: string }) {
  const { isAnyRole } = useAuth();
  const qc = useQueryClient();
  const [working, setWorking] = useState(false);

  const { data: m } = useQuery({
    queryKey: ["m", measurementId],
    queryFn: async () => (await supabase.from("measurements").select("*").eq("id", measurementId).single()).data!,
  });
  const { data: items = [] } = useQuery({
    queryKey: ["mi", measurementId],
    queryFn: () => buscarTodas((a, b) => supabase.from("measurement_items").select("valor,valor_glosa,quantidade").eq("measurement_id", measurementId).order("id").range(a, b)),
  });
  const { data: allocs = [] } = useQuery({
    queryKey: ["alloc", measurementId],
    queryFn: () => buscarTodas((a, b) => supabase.from("allocations").select("subtotal,validado").eq("measurement_id", measurementId).order("id").range(a, b)),
  });
  const { data: rides = [] } = useQuery({
    queryKey: ["rides-sum", measurementId],
    queryFn: () => buscarTodas((a, b) => supabase.from("ride_records").select("valor_item").eq("measurement_id", measurementId).order("id").range(a, b)),
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", measurementId],
    queryFn: () => buscarTodas((a, b) => supabase.from("expense_records").select("valor").eq("measurement_id", measurementId).order("id").range(a, b)),
  });

  const calc = useMemo(() => {
    const itensBruto = round3(items.reduce((s, x) => s + Number(x.valor || 0), 0));
    const itensGlosa = round3(items.reduce((s, x) => s + Number(x.valor_glosa || 0), 0));
    const allocsTotal = round3(allocs.reduce((s, x) => s + Number(x.subtotal || 0), 0));
    const ridesTotal = round3(rides.reduce((s, x) => s + Number(x.valor_item || 0), 0));
    const despesasTotal = round3(expenses.reduce((s, x) => s + Number(x.valor || 0), 0));
    return { itensBruto, itensGlosa, allocsTotal, ridesTotal, despesasTotal, brutoTotal: round3(itensBruto + despesasTotal) };
  }, [items, allocs, rides, expenses]);

  if (!m) return <Carregando cartao />;

  const mBruto = Number(m.valor_bruto ?? 0);
  const mGlosa = Number(m.valor_glosa ?? 0);
  const mSla = Number(m.valor_glosa_sla ?? 0);
  const mLiq = Number(m.valor_liquido ?? 0);

  const checks: { label: string; a: number; b: number; optional?: boolean; tol?: number }[] = [
    { label: "Bruto (BM) × itens + despesas", a: mBruto, b: calc.brutoTotal },
    { label: "Glosa (BM) × soma das glosas dos itens", a: mGlosa, b: calc.itensGlosa },
    // Rateio cobre somente serviços (QQP); despesas reembolsáveis não são rateadas.
    // Por isso comparamos contra itensBruto (serviços), não contra o bruto total.
    { label: "Serviços (itens) × total do Rateio", a: calc.itensBruto, b: calc.allocsTotal, optional: calc.allocsTotal === 0, tol: TOL_RATEIO },
    // Consolidado de corridas é informativo: valor_item agrega somente a parcela
    // por corrida (ex.: tarifa variável), não o bruto total da medição (que inclui
    // tarifas fixas, KM, espera etc.). Marcado como opcional para não bloquear o fechamento.
    { label: "Bruto (BM) × total do Consolidado (corridas)", a: mBruto, b: calc.ridesTotal, optional: true },
    { label: "Líquido = Bruto - Glosa - Glosa SLA", a: mLiq, b: mBruto - mGlosa - mSla },
  ];
  const errs = checks.filter((c) => !c.optional && Math.abs((c.a ?? 0) - (c.b ?? 0)) > (c.tol ?? TOL));
  const okToClose = errs.length === 0;

  const closed = m.status === "aprovado";
  const canClose = isAnyRole(["admin", "gestor"]);
  const currentIdx = STEPS.findIndex((s) => s.key === m.status);

  const close = async () => {
    setWorking(true);
    try {
      await changeMeasurementStatus(measurementId, "aprovado");
      toast.success("Medição fechada");
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
      qc.invalidateQueries({ queryKey: ["all-measurements"] });
    } catch (e) { toast.error((e as Error).message); } finally { setWorking(false); }
  };
  const reopen = async () => {
    setWorking(true);
    try {
      const motivo = await pedirMotivo("Motivo para reabrir a medição (fica no histórico):");
      if (!motivo) throw new Error("Reabertura cancelada: informe o motivo.");
      await changeMeasurementStatus(measurementId, "aprovacao_gestor", motivo);
      toast.success("Medição reaberta");
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
      qc.invalidateQueries({ queryKey: ["all-measurements"] });
    } catch (e) { toast.error((e as Error).message); } finally { setWorking(false); }
  };

  const recalcTotals = async () => {
    setWorking(true);
    try {
      const bruto = calc.brutoTotal;
      const glosa = calc.itensGlosa;
      const { error } = await supabase
        .from("measurements")
        .update({ valor_bruto: bruto, valor_glosa: glosa, valor_liquido: bruto - glosa - mSla })
        .eq("id", measurementId);
      if (error) throw error;
      toast.success("Totais recalculados a partir de itens e despesas");
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
    } catch (e) { toast.error((e as Error).message); } finally { setWorking(false); }
  };

  return (
    <div className="space-y-4">
      {/* Trilha de status */}
      <Card className="p-6">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg text-foreground">Trilha de Validação</h3>
            <p className="text-xs text-muted-foreground">Etapas concluídas e responsáveis (carimbo de tempo).</p>
          </div>
          {closed && (
            <div className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-1 text-xs font-semibold uppercase tracking-wider text-success">
              <Lock className="h-3.5 w-3.5" /> Fechada
            </div>
          )}
        </div>
        <ol className="relative space-y-5">
          {STEPS.map((s, i) => {
            const done = i < currentIdx;
            const current = i === currentIdx;
            const ts = s.stamp ? (m as any)[s.stamp] : null;
            const isLast = i === STEPS.length - 1;
            const dotClass = done
              ? "bg-success border-success"
              : current
                ? "bg-accent border-accent animate-pulse"
                : "bg-muted border-border";
            const lineClass = done ? "bg-success/40" : "bg-border";
            return (
              <li key={s.key} className="relative flex gap-4">
                {!isLast && <span className={`absolute left-[11px] top-6 h-[calc(100%+4px)] w-0.5 ${lineClass}`} />}
                <span className={`z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-4 border-background ${dotClass}`}>
                  {done && <CheckCircle2 className="h-3 w-3 text-success-foreground" />}
                </span>
                <div className="flex flex-1 items-baseline justify-between gap-3">
                  <div>
                    <p className={`text-sm font-semibold ${done || current ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
                    {current && !closed && <p className="mt-0.5 text-2xs text-accent">Em andamento…</p>}
                  </div>
                  <span className="text-2xs text-muted-foreground">{fmtDate(ts)}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      {/* Validador de totais */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold">Validação de Totais</h3>
            <p className="text-xs text-muted-foreground">Confere consistência entre BM, Rateio e Consolidado.</p>
          </div>
          {canClose && !closed && (
            <Button size="sm" variant="outline" onClick={recalcTotals} disabled={working}>
              <RefreshCw className="mr-1 h-4 w-4" /> Recalcular totais
            </Button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 text-left font-medium">Verificação</th>
                <th className="py-2 text-right font-medium">Valor A</th>
                <th className="py-2 text-right font-medium">Valor B</th>
                <th className="py-2 text-right font-medium">Diferença</th>
                <th className="py-2 text-center font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => {
                const diff = (c.a ?? 0) - (c.b ?? 0);
                const ok = Math.abs(diff) <= (c.tol ?? TOL) || c.optional;
                return (
                  <tr key={c.label} className="border-b">
                    <td className="py-2">{c.label}{c.optional ? <span className="ml-1 text-xs text-muted-foreground">(opcional)</span> : null}</td>
                    <td className="py-2 text-right font-mono">{fmt(c.a)}</td>
                    <td className="py-2 text-right font-mono">{fmt(c.b)}</td>
                    <td className={`py-2 text-right font-mono ${ok ? "" : "text-destructive"}`}>{fmt(diff)}</td>
                    <td className="py-2 text-center">
                      {ok ? <CheckCircle2 className="mx-auto h-4 w-4 text-success" />
                        : <AlertTriangle className="mx-auto h-4 w-4 text-destructive" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {errs.length > 0 && (
          <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            {errs.length} inconsistência(s) — corrija antes de fechar a medição.
          </div>
        )}
      </Card>

      {/* Fechamento */}
      <Card className="overflow-hidden rounded-md border-0 bg-sidebar p-6 text-sidebar-foreground shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h3 className="font-display text-lg text-sidebar-foreground">Fechamento da Medição</h3>
            <p className="mt-1 text-xs text-sidebar-foreground/70">
              {closed ? "Medição fechada — somente admin/gestor pode reabrir."
                : okToClose ? "Pronto para fechar. Esta ação registra a aprovação e bloqueia novas edições."
                : "Corrija as inconsistências acima para liberar o fechamento."}
            </p>
          </div>
          <div className="flex gap-2">
            {!closed && canClose && (
              <Button
                onClick={close}
                disabled={working || !okToClose}
                className="bg-accent font-semibold uppercase tracking-wider text-accent-foreground hover:bg-accent/90"
              >
                <Lock className="mr-1 h-4 w-4" /> Fechar medição
              </Button>
            )}
            {closed && canClose && (
              <Button
                variant="outline"
                onClick={reopen}
                disabled={working}
                className="border-sidebar-foreground/30 bg-transparent text-sidebar-foreground hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground"
              >
                <Unlock className="mr-1 h-4 w-4" /> Reabrir
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
