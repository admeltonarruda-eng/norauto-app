import { createFileRoute, Link } from "@tanstack/react-router";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Carregando } from "@/components/EstadosLista";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "../contratos/$id";
import { compareQqp } from "@/lib/compare-qqp";

import { MekkoShareBar, type MekkoSegment } from "@/components/MekkoShareBar";
import { isQqpVigente } from "@/lib/qqp-vigencia";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { changeMeasurementStatus, type FlowStatus } from "@/lib/measurement-flow";
import { MeasurementStatusHistory } from "@/components/MeasurementStatusHistory";
import { BmSendApprovalCard } from "@/components/BmSendApprovalCard";
import { QueryErrorCard } from "@/components/QueryErrorCard";

const ARAUJO_CONTRACT = "4600011880";
const BmFornImportDialog = lazy(() =>
  import("@/components/BmFornImportDialog").then((module) => ({ default: module.BmFornImportDialog })),
);
const BmAraujoImportDialog = lazy(() =>
  import("@/components/BmAraujoImportDialog").then((module) => ({ default: module.BmAraujoImportDialog })),
);
const MeasurementValidationPanel = lazy(() =>
  import("@/components/MeasurementValidationPanel").then((module) => ({ default: module.MeasurementValidationPanel })),
);
const AiValidationPanel = lazy(() =>
  import("@/components/AiValidationPanel").then((module) => ({ default: module.AiValidationPanel })),
);
const BmPadraoCard = lazy(() => import("@/components/medicoes/BmPadraoCard").then((x) => ({ default: x.BmPadraoCard })));
const PrecoBaseAviso = lazy(() => import("@/components/medicoes/PrecoBaseAviso").then((x) => ({ default: x.PrecoBaseAviso })));
const DossieMedicao = lazy(() => import("@/components/medicoes/DossieMedicao").then((x) => ({ default: x.DossieMedicao })));
const BmMpsaSummary = lazy(() =>
  import("@/components/BmMpsaSummary").then((module) => ({ default: module.BmMpsaSummary })),
);

export const Route = createFileRoute("/_app/medicoes/$id")({
  component: Page,
  head: () => ({ meta: [
    { title: "Detalhe da Medição | Gestão Norauto" },
    { name: "description", content: "Conferência de boletins, rateios, glosas e validação da medição contratual Norauto." },
    { property: "og:title", content: "Detalhe da Medição | Gestão Norauto" },
    { property: "og:description", content: "Acompanhe valores validados, boletins do fornecedor e glosas da medição." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  errorComponent: ({ error, reset }) => (
    <RouteError error={error} reset={reset} title="Não foi possível abrir esta medição" />
  ),
  notFoundComponent: () => (
    <RouteNotFound title="Medição não encontrada" backTo="/medicoes" backLabel="Voltar ao kanban" />
  ),
});
const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PAGE_SIZE = 1000;

async function fetchAllEq<T = any>(
  table: string,
  select: string,
  column: string,
  value: string,
  options?: { orderBy?: string; ascending?: boolean },
): Promise<T[]> {
  const out: T[] = [];
  let from = 0;

  while (true) {
    let query = (supabase as any).from(table).select(select).eq(column, value);
    if (options?.orderBy) {
      query = query.order(options.orderBy, { ascending: options.ascending ?? true });
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return out;
}

async function fetchAllIn<T = any>(
  table: string,
  select: string,
  column: string,
  values: string[],
): Promise<T[]> {
  if (values.length === 0) return [];

  const out: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await (supabase as any)
      .from(table)
      .select(select)
      .in(column, values)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return out;
}

const NEXT: Record<string, { next: string; label: string; roles: string[] }> = {
  rascunho: { next: "enviado_fornecedor", label: "Enviar para validação", roles: ["fornecedor", "admin", "gestor"] },
  enviado_fornecedor: { next: "em_validacao_fiscal", label: "Iniciar validação fiscal", roles: ["fiscal", "admin"] },
  em_validacao_fiscal: { next: "em_rateio_analista", label: "Concluir validação · Enviar p/ rateio", roles: ["fiscal", "admin"] },
  em_rateio_analista: { next: "aprovacao_gestor", label: "Concluir rateio · Enviar p/ aprovação", roles: ["analista", "admin"] },
  aprovacao_gestor: { next: "aprovado", label: "Aprovar medição", roles: ["gestor", "admin"] },
};

function Page() {
  const { id } = Route.useParams();
  const { isAnyRole } = useAuth();
  const qc = useQueryClient();
  const [showZeroed, setShowZeroed] = useState(true);
  const [showAllCcs, setShowAllCcs] = useState(true);
  const [activeTab, setActiveTab] = useState("bm_forn");

  const { data: m, error: mError, refetch: refetchM } = useQuery({
    queryKey: ["m", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("measurements").select("*, contracts(*)").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Medição não encontrada ou você não tem acesso a ela.");
      return data;
    },
  });
  const { data: items = [] } = useQuery({
    queryKey: ["mi", id],
    queryFn: async () => fetchAllEq("measurement_items", "*, qqp_items(linha,descricao,unidade)", "measurement_id", id),
  });
  const { data: qqpRaw = [] } = useQuery({
    enabled: !!m,
    queryKey: ["qqp-for", m?.contract_id],
    queryFn: async () => (await supabase.from("qqp_items").select("*").eq("contract_id", m!.contract_id)).data ?? [],
  });
  const qqp = useMemo(
    () =>
      [...qqpRaw]
        .filter((q) => isQqpVigente(q as { vigencia_competencia?: string | null }, m?.competencia ?? null))
        .sort((a, b) => compareQqp(a.linha, b.linha)),
    [qqpRaw, m?.competencia],
  );
  const { data: rides = [] } = useQuery({
    queryKey: ["rides", id],
    queryFn: async () => fetchAllEq("ride_records", "*", "measurement_id", id),
    enabled: activeTab === "rides",
  });
  const { data: allocs = [] } = useQuery({
    queryKey: ["alloc", id],
    queryFn: async () => fetchAllEq("allocations", "*", "measurement_id", id),
  });
  const { data: passagens = [] } = useQuery({
    queryKey: ["passagens", id],
    queryFn: async () => fetchAllEq("passagens", "*", "measurement_id", id, { orderBy: "data_viagem" }),
    enabled: activeTab === "passagens",
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", id],
    queryFn: async () => fetchAllEq("expense_records", "id,valor", "measurement_id", id),
  });

  const { data: priorMeas = [] } = useQuery({
    enabled: !!m,
    queryKey: ["prior-meas", m?.contract_id, m?.competencia],
    queryFn: async () => (await supabase.from("measurements").select("id,competencia").eq("contract_id", m!.contract_id).lt("competencia", m!.competencia).order("competencia")).data ?? [],
  });
  const { data: priorItems = [] } = useQuery({
    enabled: activeTab === "valid" && priorMeas.length > 0,
    queryKey: ["prior-items", priorMeas.map((p) => p.id).join(",")],
    queryFn: async () => fetchAllIn("measurement_items", "qqp_item_id,quantidade,valor", "measurement_id", priorMeas.map((p) => p.id)),
  });
  const itemsByQqp = useMemo(() => {
    const grouped = new Map<string, any>();
    for (const item of items) {
      const key = String(item?.qqp_item_id ?? "");
      if (!key) continue;
      const current = grouped.get(key);
      if (current) {
        current.quantidade = Number(current.quantidade ?? 0) + Number(item?.quantidade ?? 0);
        current.quantidade_glosa = Number(current.quantidade_glosa ?? 0) + Number(item?.quantidade_glosa ?? 0);
        current.valor = Number(current.valor ?? 0) + Number(item?.valor ?? 0);
        current.valor_glosa = Number(current.valor_glosa ?? 0) + Number(item?.valor_glosa ?? 0);
        current.validado = Boolean(current.validado) && Boolean(item?.validado);
      } else {
        grouped.set(key, { ...item });
      }
    }
    return grouped;
  }, [items]);

  const upsertItem = useMutation({
    mutationFn: async ({ qqp_item_id, qtd, qtdGlosa, preco }: { qqp_item_id: string; qtd: number; qtdGlosa: number; preco: number }) => {
      const valor = qtd * preco;
      const valor_glosa = qtdGlosa * preco;
      const exists = items.find(i => i.qqp_item_id === qqp_item_id);
      if (exists) {
        await supabase.from("measurement_items").update({ quantidade: qtd, quantidade_glosa: qtdGlosa, valor, valor_glosa }).eq("id", exists.id);
      } else {
        await supabase.from("measurement_items").insert({ measurement_id: id, qqp_item_id, quantidade: qtd, quantidade_glosa: qtdGlosa, valor, valor_glosa });
      }
      // recompute totals
      const [all, expenseRows] = await Promise.all([
        fetchAllEq<{ valor: number | null; valor_glosa: number | null }>("measurement_items", "valor,valor_glosa", "measurement_id", id),
        fetchAllEq<{ valor: number | null }>("expense_records", "valor", "measurement_id", id),
      ]);
      const brutoItens = all.reduce((s, x) => s + Number(x.valor), 0);
      const brutoDespesas = expenseRows.reduce((s, x) => s + Number(x.valor), 0);
      const bruto = brutoItens + brutoDespesas;
      const glosa = all.reduce((s, x) => s + Number(x.valor_glosa), 0);
      await supabase.from("measurements").update({ valor_bruto: bruto, valor_glosa: glosa, valor_liquido: bruto - glosa - Number(m?.valor_glosa_sla || 0) }).eq("id", id);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mi", id] }); qc.invalidateQueries({ queryKey: ["m", id] }); qc.invalidateQueries({ queryKey: ["expenses", id] }); },
  });

  const advance = useMutation({
    mutationFn: async () => {
      if (!m) return;
      const step = NEXT[m.status];
      if (!step) return;
      await changeMeasurementStatus(id, step.next as FlowStatus);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["m", id] }); qc.invalidateQueries({ queryKey: ["status-history", id] }); toast.success("Status atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (mError) return <div className="p-4 sm:p-6 lg:p-8"><QueryErrorCard error={mError} onRetry={() => refetchM()} /></div>;
  if (!m) return <Carregando pagina />;
  const step = NEXT[m.status];
  const canAdvance = step && isAnyRole(step.roles as any);

  return (
    <PaginaInterna
      topo={
        <Link
          to="/contratos/$id"
          params={{ id: m.contract_id }}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao contrato
        </Link>
      }
      titulo={<>Medição <span className="text-primary">{m.competencia}</span></>}
      descricao={<>{(m as any).contracts?.contratada} <span className="mx-2 text-border">|</span> Contrato {(m as any).contracts?.numero_contrato}</>}
      extra={<StatusBadge status={m.status} />}
      acoes={canAdvance && (
          <Button onClick={() => advance.mutate()} disabled={advance.isPending}>
            {step.label}
            <span className="ml-2">→</span>
          </Button>
        )}
    >

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Bruto", value: m.valor_bruto, color: "text-foreground", sub: expenses.length > 0 ? `Inclui despesas: ${fmt(expenses.reduce((s, x) => s + Number(x.valor ?? 0), 0))}` : null, delay: "stagger-1" },
          { label: "Glosa", value: m.valor_glosa, color: "text-destructive", delay: "stagger-2" },
          { label: "Glosa SLA", value: m.valor_glosa_sla, color: "text-attention", delay: "stagger-3" },
          { label: "Líquido", value: m.valor_liquido, color: "text-primary", highlight: true, delay: "stagger-4" }
        ].map((kpi, idx) => (
          <Card 
            key={idx} 
            className={cn(
              "hover-lift relative overflow-hidden border-none p-6 animate-fade-up cubic-bezier", 
              kpi.delay,
              kpi.highlight ? "bg-primary text-primary-foreground shadow-2xl shadow-primary/20" : "bg-card shadow-sm border border-border/50"
            )}
          >
            <div className={cn("text-2xs font-bold uppercase tracking-[0.2em]", kpi.highlight ? "text-primary-foreground/70" : "text-muted-foreground")}>
              {kpi.label}
            </div>
            <div className={cn("mt-3 font-display text-3xl leading-none", kpi.highlight ? "text-primary-foreground" : kpi.color)}>
              {fmt(Number(kpi.value))}
            </div>
            {kpi.sub && (
              <div className={cn("mt-4 text-xs font-medium", kpi.highlight ? "text-primary-foreground/60" : "text-muted-foreground/70")}>
                {kpi.sub}
              </div>
            )}
          </Card>
        ))}
      </div>


      <BmSendApprovalCard medicao={m} />

      <MeasurementStatusHistory measurementId={id} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-4">
        <TabsList className="h-auto w-full justify-start gap-2 bg-transparent p-0">
          {[
            { value: "bm_forn", label: "BM - Fornecedor" },
            { value: "bm_mpsa", label: "Boletim Norauto" },
            { value: "alloc", label: `Rateio (${allocs.length})` },
            { value: "rides", label: `Corridas (${rides.length})` },
            ...( (m as any).contracts?.numero_contrato === "4600011390" ? [{ value: "passagens", label: `Passagens (${passagens.length})` }] : [] ),
            { value: "rel_forn", label: "Consolidado" },
            { value: "valid", label: "Validação" },
            { value: "dossie", label: "Dossiê" }
          ].map((tab) => (
            <TabsTrigger 
              key={tab.value}
              value={tab.value} 
              className="rounded-full border border-border/50 bg-card px-6 py-2.5 text-sm font-medium transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-lg data-[state=active]:shadow-primary/20"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="dossie" className="mt-8 animate-fade-up">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando dossiê…</Card>}>
            <div className="space-y-4">
              <PrecoBaseAviso measurementId={id} contractId={m.contract_id} competencia={m.competencia} dataRef={(m as any).periodo_fim ?? `${m.competencia}-28`} />
              <BmPadraoCard measurementId={id} contractId={m.contract_id} />
              <DossieMedicao measurementId={id} contractId={m.contract_id} competencia={m.competencia} />
            </div>
          </Suspense>
        </TabsContent>
        <TabsContent value="valid" className="mt-8 animate-fade-up space-y-4">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando validação…</Card>}>
            <AiValidationPanel measurementId={id} />
            <MeasurementValidationPanel measurementId={id} />
          </Suspense>
        </TabsContent>



        <TabsContent value="bm_forn" className="mt-8 animate-fade-up">
          <Card className="overflow-hidden border-border/50 shadow-sm">
            <div className="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6 lg:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-xl font-semibold">Realizado Mensal</h3>
                  <p className="text-sm text-muted-foreground">
                    Lançamento das quantidades realizadas no mês pelo <strong>Fornecedor</strong>.
                  </p>
                </div>
                <div className="flex items-center gap-6">
                  <label className="flex cursor-pointer items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary/20"
                      checked={showAllCcs}
                      onChange={(e) => setShowAllCcs(e.target.checked)}
                    />
                    Centros de Custo
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary/20"
                      checked={showZeroed}
                      onChange={(e) => setShowZeroed(e.target.checked)}
                    />
                    Linhas Zeradas
                  </label>
                  <div className="flex gap-2">
                    <Suspense fallback={null}>
                    {(m as any).contracts?.numero_contrato === ARAUJO_CONTRACT ? (
                      <BmAraujoImportDialog
                      measurementId={id}
                      contractId={m.contract_id}
                      competencia={m.competencia}
                      qqp={qqp.map((q) => ({
                        id: q.id,
                        linha: q.linha,
                        descricao: q.descricao,
                        unidade: q.unidade,
                        preco_unitario: Number(q.preco_unitario_aditivo ?? q.preco_unitario),
                        vigencia_competencia: q.vigencia_competencia ?? null,
                      }))}
                      onImported={() => {}}
                      />
                    ) : null}
                    <BmFornImportDialog
                    measurementId={id}
                    contractId={m.contract_id}
                    numeroContrato={(m as any).contracts?.numero_contrato}
                    qqp={qqp.map((q) => ({
                      id: q.id,
                      linha: q.linha,
                      descricao: q.descricao,
                      unidade: q.unidade,
                      preco_unitario: Number(q.preco_unitario_aditivo ?? q.preco_unitario),
                    }))}
                    onImported={() => {}}
                    />
                    </Suspense>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border/50 overflow-hidden bg-muted/5">
                <Table>
                  <TableHeader className="bg-muted/30">
                    <TableRow className="hover:bg-transparent border-border/50">
                      <TableHead className="w-8" />
                      <TableHead className="text-2xs font-bold uppercase tracking-wider py-5">Linha</TableHead>
                      <TableHead className="text-2xs font-bold uppercase tracking-wider py-5">Descrição</TableHead>
                      <TableHead className="text-2xs font-bold uppercase tracking-wider py-5">Un.</TableHead>
                      <TableHead className="text-right text-2xs font-bold uppercase tracking-wider py-5">Preço Unit.</TableHead>
                      <TableHead className="w-32 text-2xs font-bold uppercase tracking-wider py-5">Qtd Mês</TableHead>
                      <TableHead className="text-right text-2xs font-bold uppercase tracking-wider py-5">Valor Bruto</TableHead>
                      <TableHead className="text-right w-16 text-2xs font-bold uppercase tracking-wider py-5">CCs</TableHead>
                      <TableHead className="text-right w-20 text-2xs font-bold uppercase tracking-wider py-5">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                {(() => {
                  const rows = qqp
                    .map((q) => {
                      const it = itemsByQqp.get(q.id);
                      const ccsForQ = allocs.filter((a) => a.qqp_item_id === q.id);
                      const ccQtd = ccsForQ.reduce((s, a) => s + Number(a?.quantidade ?? 0), 0);
                      const effectiveQtd = ccQtd > 0 ? ccQtd : Number(it?.quantidade ?? 0);
                      return { q, it, ccs: ccsForQ, effectiveQtd };
                    })
                    .filter(({ effectiveQtd }) => showZeroed || effectiveQtd > 0);
                  if (rows.length === 0) {
                    return (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                          Nenhuma linha com saldo. Marque "Mostrar linhas zeradas" para lançar novas quantidades.
                        </TableCell>
                      </TableRow>
                    );
                  }
                  return rows.map(({ q, it, ccs }) => (
                    <FornRow
                      key={q.id}
                      q={q}
                      it={it}
                      ccs={ccs}
                      forceOpen={showAllCcs}
                      onSave={(qtd) =>
                        upsertItem.mutate({
                          qqp_item_id: q.id,
                          qtd,
                          qtdGlosa: Number(it?.quantidade_glosa ?? 0),
                          preco: Number(q.preco_unitario),
                        })
                      }
                    />
                  ));
                })()}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>


        <TabsContent value="bm_mpsa" className="mt-8 animate-fade-up">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando boletim…</Card>}>
            <BmMpsaSummary
              measurementId={id}
              contractId={m.contract_id}
              contractNumber={(m as any).contracts?.numero_contrato}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="rides" className="mt-8 animate-fade-up">
          <Card className="overflow-hidden border-border/50 shadow-sm">
            <p className="mb-3 text-sm text-muted-foreground">{rides.length} corridas registradas. Importe o relatório do fornecedor para popular esta aba.</p>
            <Table>
              <TableHeader><TableRow><TableHead>Nº Corrida</TableHead><TableHead>Solicitante</TableHead><TableHead>CC</TableHead><TableHead>Início</TableHead><TableHead>Item QQP</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
              <TableBody>
                {rides.slice(0, 100).map(r => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs">{r.numero_corrida}</TableCell>
                    <TableCell className="text-sm">{r.solicitante}</TableCell>
                    <TableCell className="font-mono text-xs">{r.cod_centro_custo}</TableCell>
                    <TableCell className="text-xs">{r.hr_inicio ? new Date(r.hr_inicio).toLocaleString("pt-BR") : "—"}</TableCell>
                    <TableCell className="text-xs">{r.item_qqp}</TableCell>
                    <TableCell className="text-right">{r.valor_item ? fmt(Number(r.valor_item)) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
        <TabsContent value="alloc" className="mt-8 space-y-8 animate-fade-up">
          {(() => {
            // Agrega rateio por centro de custo
            const byCc = new Map<string, { label: string; sublabel?: string; value: number }>();
            (allocs as any[]).forEach((a) => {
              const key = a.cost_center_codigo || "— sem CC —";
              const cur = byCc.get(key) ?? { label: key, sublabel: a.cost_center_descricao || undefined, value: 0 };
              cur.value += Number(a.subtotal || 0);
              byCc.set(key, cur);
            });
            const segments: MekkoSegment[] = Array.from(byCc.values());
            return (
              <MekkoShareBar
                title="Distribuição por Centro de Custo"
                subtitle="Como o valor da medição se reparte entre os centros de custo"
                segments={segments}
                emptyMessage="Sem rateio executado para esta medição."
              />
            );
          })()}
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando rateio…</Card>}>
            <BmMpsaSummary
              measurementId={id}
              contractId={m.contract_id}
              contractNumber={(m as any).contracts?.numero_contrato}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="passagens" className="mt-8 animate-fade-up">
          <Card className="overflow-hidden border-border/50 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold">Banco de Passagens</h3>
                <p className="text-sm text-muted-foreground">
                  {passagens.length} passagem(ns) importada(s). Origem: importação BM - Fornecedor (Passagens Abertas).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Suspense fallback={null}><BmFornImportDialog
                  measurementId={id}
                  contractId={m.contract_id}
                  numeroContrato={(m as any).contracts?.numero_contrato}
                  triggerLabel="Importação em Massa"
                  triggerVariant="default"
                  qqp={qqp.map((q) => ({
                    id: q.id,
                    linha: q.linha,
                    descricao: q.descricao,
                    unidade: q.unidade,
                    preco_unitario: Number(q.preco_unitario_aditivo ?? q.preco_unitario),
                  }))}
                  onImported={() => { /* invalidations já são feitas no dialog */ }}
                /></Suspense>
                {passagens.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const head = ["data_venda","serie","numero_bilhete","passageiro","documento_cc","origem","destino","forma_pagamento","linha","data_viagem","tipo_servico","historico","valor"].join(";");
                      const esc = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
                      const body = passagens.map((p: any) => [
                        esc(p.data_venda), esc(p.serie), esc(p.numero_bilhete), esc(p.passageiro),
                        esc(p.documento), esc(p.origem), esc(p.destino), esc(p.forma_pagamento),
                        esc(p.linha), esc(p.data_viagem), esc(p.tipo_servico), esc(p.historico),
                        p.valor != null ? Number(p.valor).toFixed(2).replace(".", ",") : "",
                      ].join(";")).join("\n");
                      const blob = new Blob(["\ufeff" + head + "\n" + body], { type: "text/csv;charset=utf-8" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url; a.download = `passagens_${m.competencia}.csv`; a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >Exportar CSV</Button>
                )}
              </div>

            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data Venda</TableHead>
                  <TableHead>Série</TableHead>
                  <TableHead>Nº Bilhete</TableHead>
                  <TableHead>Passageiro</TableHead>
                  <TableHead>Documento (CC)</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Destino</TableHead>
                  <TableHead>Linha</TableHead>
                  <TableHead>Data Viagem</TableHead>
                  <TableHead>Tipo Serviço</TableHead>
                  <TableHead>Forma Pagto</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {passagens.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center text-muted-foreground">
                      Nenhuma passagem importada. Use "Importar relatório do fornecedor" na aba BM - Fornecedor.
                    </TableCell>
                  </TableRow>
                ) : passagens.map((p: any) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs">{p.data_venda || "—"}</TableCell>
                    <TableCell className="text-xs">{p.serie || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{p.numero_bilhete || "—"}</TableCell>
                    <TableCell className="text-sm">{p.passageiro || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{p.documento || "—"}</TableCell>
                    <TableCell className="text-xs">{p.origem || "—"}</TableCell>
                    <TableCell className="text-xs">{p.destino || "—"}</TableCell>
                    <TableCell className="text-xs">{p.linha || "—"}</TableCell>
                    <TableCell className="text-xs">{p.data_viagem || "—"}</TableCell>
                    <TableCell className="text-xs">{p.tipo_servico || "—"}</TableCell>
                    <TableCell className="text-xs">{p.forma_pagamento || "—"}</TableCell>
                    <TableCell className="text-right">{p.valor != null ? fmt(Number(p.valor)) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>



        <TabsContent value="rel_forn" className="mt-8 animate-fade-up">
          <Card className="overflow-hidden border-border/50 shadow-sm">
            <div className="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6 lg:p-8">
              <div className="space-y-1">
                <h3 className="text-xl font-semibold">Consolidado Fornecedor</h3>
                <p className="text-sm text-muted-foreground">
                  Visão consolidada dos itens medidos no período <strong>{m.competencia}</strong> · {(m as any).contracts?.contratada}
                </p>
              </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 mb-4">
              <Card className="p-3"><div className="text-xs uppercase text-muted-foreground">Itens medidos</div><div className="font-display text-lg">{Array.from(itemsByQqp.values()).filter(i => Number(i.quantidade) > 0).length}</div></Card>
              <Card className="p-3"><div className="text-xs uppercase text-muted-foreground">Total Bruto</div><div className="font-display text-lg">{fmt(Number(m.valor_bruto))}</div></Card>
              <Card className="p-3"><div className="text-xs uppercase text-muted-foreground">Total Glosa</div><div className="font-display text-lg text-destructive">{fmt(Number(m.valor_glosa))}</div></Card>
              <Card className="p-3"><div className="text-xs uppercase text-muted-foreground">Total Líquido</div><div className="font-display text-lg text-success">{fmt(Number(m.valor_liquido))}</div></Card>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Linha</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Un.</TableHead>
                  <TableHead className="text-right">Preço Unit.</TableHead>
                  <TableHead className="text-right">Qtd</TableHead>
                  <TableHead className="text-right">Bruto</TableHead>
                  <TableHead className="text-right">Glosa</TableHead>
                  <TableHead className="text-right">Líquido</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {qqp.map((q) => {
                  const it = itemsByQqp.get(q.id);
                  const qtd = Number(it?.quantidade ?? 0);
                  if (qtd === 0) return null;
                  const bruto = Number(it?.valor ?? 0);
                  const glosa = Number(it?.valor_glosa ?? 0);
                  return (
                    <TableRow key={q.id}>
                      <TableCell className="font-mono text-xs">{q.linha}</TableCell>
                      <TableCell className="max-w-xs truncate text-sm">{q.descricao}</TableCell>
                      <TableCell>{q.unidade}</TableCell>
                      <TableCell className="text-right text-sm">{fmt(Number(q.preco_unitario_aditivo ?? q.preco_unitario))}</TableCell>
                      <TableCell className="text-right">{qtd.toLocaleString("pt-BR")}</TableCell>
                      <TableCell className="text-right">{fmt(bruto)}</TableCell>
                      <TableCell className="text-right text-destructive">{fmt(glosa)}</TableCell>
                      <TableCell className="text-right font-medium text-success">{fmt(bruto - glosa)}</TableCell>
                    </TableRow>
                  );
                })}
                {Array.from(itemsByQqp.values()).filter(i => Number(i.quantidade) > 0).length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">Nenhum item medido neste período</TableCell></TableRow>
                )}
              </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </PaginaInterna>
  );
}

function FornRow({ q, it, ccs, onSave, forceOpen }: { q: any; it: any; ccs: any[]; onSave: (qtd: number) => void; forceOpen?: boolean }) {
  // Fonte da verdade do pai = soma da QUANTIDADE VALIDADA PELO FISCAL
  // (allocations.quantidade_pos_glosa). Quando ainda não há rateio,
  // cai para measurement_items.quantidade.
  const ccQtdSum = useMemo(
    () => (ccs ?? []).reduce((s, a) => s + Number(a?.quantidade_pos_glosa ?? a?.quantidade ?? 0), 0),
    [ccs],
  );
  const ccValorSum = useMemo(
    () =>
      (ccs ?? []).reduce(
        (s, a) =>
          s +
          Number(a?.quantidade_pos_glosa ?? a?.quantidade ?? 0) *
            Number(a?.preco_unitario ?? 0),
        0,
      ),
    [ccs],
  );
  const hasCcs = ccs && ccs.length > 0;
  const serverQtd = hasCcs ? ccQtdSum : Number(it?.quantidade ?? 0);
  const serverValor = hasCcs
    ? ccValorSum
    : Number(it?.valor ?? serverQtd * Number(q.preco_unitario));

  const [qtd, setQtd] = useState(String(serverQtd));
  const [dirty, setDirty] = useState(false);
  // Re-sincroniza quando os dados do servidor chegam/mudam (ex.: após import),
  // exceto se o usuário estiver editando manualmente.
  useEffect(() => {
    if (!dirty) setQtd(String(serverQtd));
  }, [serverQtd, dirty]);

  const [localOpen, setLocalOpen] = useState(false);
  const open = forceOpen ?? localOpen;
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => setLocalOpen(v);
  const qtdNum = Number(qtd);
  const valor = dirty ? qtdNum * Number(q.preco_unitario) : serverValor;
  return (
    <>
    <TableRow className="group/row transition-colors hover:bg-muted/30">
        <TableCell className="p-1">
          {hasCcs ? (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="rounded p-1 hover:bg-muted"
              aria-label={open ? "Recolher" : "Expandir"}
            >
              <span className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>›</span>
            </button>
          ) : null}
        </TableCell>
        <TableCell className="font-mono text-xs">{q.linha}</TableCell>
        <TableCell className="max-w-xs truncate text-sm">{q.descricao}</TableCell>
        <TableCell>{q.unidade}</TableCell>
        <TableCell className="text-right text-sm">{fmt(Number(q.preco_unitario))}</TableCell>
        <TableCell>
          <Input
            type="number"
            step="0.001"
            value={qtd}
            aria-label={`Quantidade realizada para a linha ${q.linha}`}
            onChange={(e) => { setDirty(true); setQtd(e.target.value); }}
            onBlur={() => { onSave(Number(qtd)); setDirty(false); }}
            className="h-9 focus-visible:ring-primary focus-visible:ring-offset-1"
          />
        </TableCell>
        <TableCell className="text-right font-medium">{fmt(valor)}</TableCell>
        <TableCell className="text-right text-xs text-muted-foreground">{ccs.length || "—"}</TableCell>
        <TableCell className="text-right">
          {it?.validado ? (
            <span className="inline-flex items-center rounded-full bg-success/10 px-2 py-0.5 text-2xs font-medium text-success">✓ Validado</span>
          ) : (
            <span className="text-2xs text-muted-foreground">—</span>
          )}
        </TableCell>
      </TableRow>
      {open && hasCcs && ccs.map((a) => (
        <TableRow key={a.id} className="bg-muted/20">
          <TableCell />
          <TableCell colSpan={2} className="pl-8 text-2xs text-muted-foreground">
            ↳ <span className="font-mono">{a.cost_center_codigo || "— sem CC —"}</span>
            {a.cost_center_descricao ? <span className="ml-2">{a.cost_center_descricao}</span> : null}
          </TableCell>
          <TableCell className="text-2xs text-muted-foreground">{q.unidade}</TableCell>
          <TableCell className="text-right font-mono text-2xs text-muted-foreground">{fmt(Number(a.preco_unitario))}</TableCell>
          <TableCell className="text-right font-mono text-2xs">{Number(a.quantidade).toLocaleString("pt-BR")}</TableCell>
          <TableCell className="text-right font-mono text-2xs">{fmt(Number(a.subtotal))}</TableCell>
          <TableCell className="text-right text-2xs text-muted-foreground">{a.validado ? "✓" : "—"}</TableCell>
          <TableCell />

        </TableRow>
      ))}
    </>
  );
}

