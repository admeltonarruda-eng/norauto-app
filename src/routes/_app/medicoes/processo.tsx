import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, ChevronLeft, ChevronRight, FileDown, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { compareQqp } from "@/lib/compare-qqp";
import { isQqpVigente } from "@/lib/qqp-vigencia";
import { exportToPDF } from "@/lib/export-report";
import { changeMeasurementStatus, type FlowStatus } from "@/lib/measurement-flow";

const BmFornImportDialog = lazy(() => import("@/components/BmFornImportDialog").then((m) => ({ default: m.BmFornImportDialog })));
const MedicaoCompletaImportDialog = lazy(() => import("@/components/MedicaoCompletaImportDialog").then((m) => ({ default: m.MedicaoCompletaImportDialog })));
const BmFornecedorComparacaoDialog = lazy(() => import("@/components/BmFornecedorComparacaoDialog").then((m) => ({ default: m.BmFornecedorComparacaoDialog })));
const AiValidationPanel = lazy(() => import("@/components/AiValidationPanel").then((m) => ({ default: m.AiValidationPanel })));
const MeasurementValidationPanel = lazy(() => import("@/components/MeasurementValidationPanel").then((m) => ({ default: m.MeasurementValidationPanel })));

export const Route = createFileRoute("/_app/medicoes/processo")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Processo guiado de medição | Norauto" },
      { name: "description", content: "Assistente passo a passo: importar BM, conferir glosas e SLA, ratear por centro de custo, aprovar e gerar relatório." },
      { property: "og:title", content: "Processo guiado de medição | Norauto" },
      { property: "og:description", content: "Medição e controle completo em cinco etapas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STEPS = ["Contrato e competência", "Importar BM", "Conferência, glosas e SLA", "Rateio por CC", "Aprovação e relatório"];
const STATUS_LABEL: Record<string, string> = {
  rascunho: "Rascunho", enviado_fornecedor: "Enviado pelo fornecedor", em_validacao_fiscal: "Em validação fiscal",
  em_rateio_analista: "Em rateio (analista)", aprovacao_gestor: "Aprovação do gestor", aprovado: "Aprovado", rejeitado: "Rejeitado",
};
const NEXT: Record<string, { next: string; label: string; roles: string[]; stamp?: string }> = {
  rascunho: { next: "enviado_fornecedor", label: "Enviar para validação", roles: ["fornecedor", "admin", "gestor"], stamp: "enviado_em" },
  enviado_fornecedor: { next: "em_validacao_fiscal", label: "Iniciar validação fiscal", roles: ["fiscal", "admin"] },
  em_validacao_fiscal: { next: "em_rateio_analista", label: "Concluir validação fiscal", roles: ["fiscal", "admin"], stamp: "validado_fiscal_em" },
  em_rateio_analista: { next: "aprovacao_gestor", label: "Concluir rateio", roles: ["analista", "admin"], stamp: "ratificado_analista_em" },
  aprovacao_gestor: { next: "aprovado", label: "Aprovar medição", roles: ["gestor", "admin"], stamp: "aprovado_gestor_em" },
};
const r3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;
const fmt = (n: number) => r3(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 });

function defaultPeriod() {
  const d = new Date();
  const c = d.getDate() >= 16 ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : new Date(d.getFullYear(), d.getMonth(), 1);
  const prev = new Date(c.getFullYear(), c.getMonth() - 1, 16);
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return {
    competencia: c.toLocaleString("pt-BR", { month: "short" }).replace(".", "").toUpperCase() + "/" + c.getFullYear(),
    inicio: iso(prev),
    fim: iso(new Date(c.getFullYear(), c.getMonth(), 15)),
  };
}

function Page() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const [step, setStep] = useState(0);
  const [contractId, setContractId] = useState("");
  const [measurementId, setMeasurementId] = useState("");
  const def = useMemo(defaultPeriod, []);
  const [comp, setComp] = useState(def.competencia);
  const [ini, setIni] = useState(def.inicio);
  const [fim, setFim] = useState(def.fim);

  const { data: contracts = [] } = useQuery({
    queryKey: ["wiz-contracts"],
    queryFn: async () => (await supabase.from("contracts").select("id,numero_contrato,contratada,status").order("contratada")).data ?? [],
  });
  const { data: measurements = [] } = useQuery({
    enabled: !!contractId,
    queryKey: ["wiz-meas", contractId],
    queryFn: async () => (await supabase.from("measurements").select("id,competencia,status").eq("contract_id", contractId).order("periodo_inicio", { ascending: false })).data ?? [],
  });
  const { data: m } = useQuery({
    enabled: !!measurementId,
    queryKey: ["m", measurementId],
    queryFn: async () => (await supabase.from("measurements").select("*, contracts(*)").eq("id", measurementId).single()).data,
  });
  const { data: qqpRaw = [] } = useQuery({
    enabled: !!contractId,
    queryKey: ["qqp-for", contractId],
    queryFn: async () => (await supabase.from("qqp_items").select("*").eq("contract_id", contractId)).data ?? [],
  });
  const qqp = useMemo(() => [...qqpRaw].filter((q) => isQqpVigente(q as any, m?.competencia ?? null)).sort((a, b) => compareQqp(a.linha, b.linha)), [qqpRaw, m?.competencia]);
  const { data: items = [] } = useQuery({
    enabled: !!measurementId,
    queryKey: ["mi", measurementId],
    queryFn: async () => (await supabase.from("measurement_items").select("*, qqp_items(linha,descricao,unidade)").eq("measurement_id", measurementId).range(0, 4999)).data ?? [],
  });
  const { data: allocs = [] } = useQuery({
    enabled: !!measurementId,
    queryKey: ["alloc", measurementId],
    queryFn: async () => (await supabase.from("allocations").select("cost_center_codigo,cost_center_descricao,subtotal").eq("measurement_id", measurementId).range(0, 9999)).data ?? [],
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["m", measurementId] });
    qc.invalidateQueries({ queryKey: ["mi", measurementId] });
    qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
  };

  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("measurements").insert({ contract_id: contractId, competencia: comp.trim().toUpperCase(), periodo_inicio: ini, periodo_fim: fim }).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => { setMeasurementId(id); qc.invalidateQueries({ queryKey: ["wiz-meas", contractId] }); toast.success("Medição criada"); setStep(1); },
    onError: (e: Error) => toast.error(e.message),
  });

  const advance = useMutation({
    mutationFn: async () => {
      const s = m && NEXT[m.status];
      if (!s) return;
      await changeMeasurementStatus(measurementId, s.next as FlowStatus);
    },
    onSuccess: () => { refresh(); toast.success("Etapa concluída"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const ccTotals = useMemo(() => {
    const map = new Map<string, { cc: string; desc: string; total: number }>();
    for (const a of allocs as any[]) {
      const k = a.cost_center_codigo;
      const cur = map.get(k) ?? { cc: k, desc: a.cost_center_descricao ?? "", total: 0 };
      cur.total = r3(cur.total + r3(a.subtotal));
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [allocs]);
  const totalRateado = r3(ccTotals.reduce((s, c) => s + c.total, 0));
  const bruto = r3(Number(m?.valor_bruto ?? 0));
  const glosa = r3(Number(m?.valor_glosa ?? 0));
  const sla = r3(Number(m?.valor_glosa_sla ?? 0));
  const liquido = r3(Number(m?.valor_liquido ?? 0));
  const diffRateio = r3(bruto - totalRateado);

  const gerarPdf = () => {
    const c = (m as any)?.contracts;
    const rows = [
      ...(items as any[]).map((i) => ({ tipo: "Item", ref: i.qqp_items?.linha ?? "", desc: i.qqp_items?.descricao ?? "", qtd: r3(i.quantidade).toLocaleString("pt-BR"), valor: fmt(i.valor), glosa: fmt(i.valor_glosa) })),
      ...ccTotals.map((cc) => ({ tipo: "Rateio CC", ref: cc.cc, desc: cc.desc, qtd: "", valor: fmt(cc.total), glosa: "" })),
      { tipo: "Resumo", ref: "", desc: "Valor bruto", qtd: "", valor: fmt(bruto), glosa: "" },
      { tipo: "Resumo", ref: "", desc: "Glosa (BM fornecedor)", qtd: "", valor: fmt(glosa), glosa: "" },
      { tipo: "Resumo", ref: "", desc: "Glosa SLA", qtd: "", valor: fmt(sla), glosa: "" },
      { tipo: "Resumo", ref: "", desc: `Líquido · Status: ${STATUS_LABEL[m?.status ?? ""] ?? m?.status}`, qtd: "", valor: fmt(liquido), glosa: "" },
    ];
    exportToPDF(
      `medicao_${c?.numero_contrato ?? ""}_${(m?.competencia ?? "").replace("/", "-")}`,
      `Norauto · Medição ${m?.competencia} · ${c?.contratada ?? ""} (${c?.numero_contrato ?? ""})`,
      [
        { header: "Tipo", key: "tipo" }, { header: "Linha/CC", key: "ref" }, { header: "Descrição", key: "desc" },
        { header: "Qtd", key: "qtd", align: "right" }, { header: "Valor", key: "valor", align: "right" }, { header: "Glosa", key: "glosa", align: "right" },
      ],
      rows,
      { cliente: { contractId: (m as any)?.contract_id ?? null, cnpj: c?.cnpj ?? null, nome: c?.contratada ?? null } },
    );
  };

  const canNext = step === 0 ? !!measurementId : true;
  const nextStatus = m ? NEXT[m.status] : undefined;

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="font-display text-2xl font-bold">Processo guiado de medição</h1>
        <p className="text-sm text-muted-foreground">Do boletim do fornecedor à aprovação final, em cinco etapas.</p>
      </div>

      <ol className="grid gap-2 sm:grid-cols-5">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              disabled={i > 0 && !measurementId}
              onClick={() => setStep(i)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md border p-3 text-left text-xs font-medium transition disabled:opacity-50",
                i === step ? "border-primary bg-primary text-primary-foreground" : i < step ? "border-accent/40 bg-accent/10" : "bg-card",
              )}
            >
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px]", i === step ? "border-primary-foreground" : "")}>
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {s}
            </button>
          </li>
        ))}
      </ol>

      {m && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Kpi label="Bruto" value={fmt(bruto)} />
          <Kpi label="Glosa fornecedor" value={fmt(glosa)} />
          <Kpi label="Glosa SLA" value={fmt(sla)} />
          <Kpi label="Líquido" value={fmt(liquido)} highlight />
        </div>
      )}

      <Card className="p-6">
        <Suspense fallback={<div className="text-sm text-muted-foreground">Carregando…</div>}>
          {step === 0 && (
            <div className="space-y-5">
              <div className="max-w-xl space-y-2">
                <Label>Contrato</Label>
                <Select value={contractId} onValueChange={(v) => { setContractId(v); setMeasurementId(""); }}>
                  <SelectTrigger><SelectValue placeholder="Selecione o contrato" /></SelectTrigger>
                  <SelectContent>
                    {contracts.map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {contractId && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="space-y-3 rounded-md border p-4">
                    <div className="text-sm font-semibold">Continuar uma medição existente</div>
                    {measurements.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma medição neste contrato.</p> : (
                      <Select value={measurementId} onValueChange={setMeasurementId}>
                        <SelectTrigger><SelectValue placeholder="Selecione a competência" /></SelectTrigger>
                        <SelectContent>
                          {measurements.map((x) => <SelectItem key={x.id} value={x.id}>{x.competencia} · {STATUS_LABEL[x.status] ?? x.status}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-3 rounded-md border p-4">
                    <div className="text-sm font-semibold">Criar nova medição</div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1"><Label className="text-xs">Competência</Label><Input value={comp} onChange={(e) => setComp(e.target.value)} /></div>
                      <div className="space-y-1"><Label className="text-xs">Início</Label><Input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></div>
                      <div className="space-y-1"><Label className="text-xs">Fim</Label><Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></div>
                    </div>
                    <Button onClick={() => create.mutate()} disabled={create.isPending || !comp || !ini || !fim}>Criar medição</Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 1 && m && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Importe o boletim de medição do fornecedor. Os itens são casados com o QQP vigente do contrato.</p>
              <div className="flex flex-wrap gap-3">
                <BmFornImportDialog measurementId={measurementId} qqp={qqp as any} onImported={refresh} numeroContrato={(m as any).contracts?.numero_contrato} contractId={contractId} triggerLabel="Importar BM do fornecedor" />
                <MedicaoCompletaImportDialog measurementId={measurementId} contractId={contractId} competencia={m.competencia} onImported={refresh} />
              </div>
              <div className="text-sm"><b>{items.length}</b> itens lançados nesta medição.</div>
            </div>
          )}

          {step === 2 && m && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Compare o BM do fornecedor com o lançado, revise as glosas e registre o SLA.</p>
              <div className="flex flex-wrap gap-3">
                <BmFornecedorComparacaoDialog measurementId={measurementId} contractId={contractId} onApplied={refresh} />
                <Button variant="outline" asChild><Link to="/sla"><ExternalLink className="mr-2 h-4 w-4" />Avaliar SLA</Link></Button>
              </div>
              <AiValidationPanel measurementId={measurementId} />
              <MeasurementValidationPanel measurementId={measurementId} />
            </div>
          )}

          {step === 3 && m && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">Distribuição do valor da medição por centro de custo.</p>
                <Button variant="outline" asChild><Link to="/medicoes/$id" params={{ id: measurementId }}><ExternalLink className="mr-2 h-4 w-4" />Editar rateio na medição</Link></Button>
              </div>
              {ccTotals.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum rateio lançado ainda.</p> : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-2 text-left">CC</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Valor</th></tr></thead>
                    <tbody>{ccTotals.map((c) => <tr key={c.cc} className="border-t"><td className="p-2 tabular-nums">{c.cc}</td><td className="p-2">{c.desc}</td><td className="p-2 text-right tabular-nums">{fmt(c.total)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <div className={cn("text-sm font-medium", Math.abs(diffRateio) > 0.001 ? "text-destructive" : "text-success")}>
                Total rateado {fmt(totalRateado)} · Diferença para o bruto {fmt(diffRateio)}
              </div>
            </div>
          )}

          {step === 4 && m && (
            <div className="space-y-5">
              <div className="text-sm">Status atual: <b>{STATUS_LABEL[m.status] ?? m.status}</b></div>
              <ol className="space-y-1 text-sm">
                {[["enviado_em", "Enviada"], ["validado_fiscal_em", "Validação fiscal"], ["ratificado_analista_em", "Rateio ratificado"], ["aprovado_gestor_em", "Aprovação do gestor"]].map(([k, l]) => (
                  <li key={k} className="flex items-center gap-2">
                    <span className={cn("h-2 w-2 rounded-full", (m as any)[k] ? "bg-success" : "bg-muted-foreground/30")} />
                    {l} {(m as any)[k] && <span className="text-muted-foreground">· {new Date((m as any)[k]).toLocaleString("pt-BR")}</span>}
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-3">
                {nextStatus && (
                  <Button onClick={() => advance.mutate()} disabled={advance.isPending || !isAnyRole(nextStatus.roles as any)} title={!isAnyRole(nextStatus.roles as any) ? "Seu perfil não pode executar esta etapa" : undefined}>
                    {nextStatus.label}
                  </Button>
                )}
                <Button variant="outline" onClick={gerarPdf}><FileDown className="mr-2 h-4 w-4" />Gerar relatório PDF</Button>
              </div>
            </div>
          )}
        </Suspense>
      </Card>

      <div className="flex justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Voltar</Button>
        <Button disabled={step === STEPS.length - 1 || !canNext} onClick={() => setStep((s) => s + 1)}>Avançar<ChevronRight className="ml-1 h-4 w-4" /></Button>
      </div>
    </div>
  );
}

function Kpi({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <Card className={cn("p-4", highlight && "border-accent/40 bg-accent/10")}>
      <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-lg font-bold tabular-nums">{value}</div>
    </Card>
  );
}
