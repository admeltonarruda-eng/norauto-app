import { pedirMotivo } from "@/components/Confirmar";
import { usePermissoes } from "@/hooks/use-permissoes";
import { Status } from "@/components/dados/StatusPill";
import { createFileRoute, Link } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { CabecalhoModulo } from "@/components/dados";
import { Carregando } from "@/components/EstadosLista";
import { useServerFn } from "@tanstack/react-start";
import { provisionMeasurements } from "@/lib/provisioning.functions";
import { changeMeasurementStatus } from "@/lib/measurement-flow";
import { ContractBillingFronts } from "@/components/ContractBillingFronts";
import { ContractManagementPanel } from "@/components/ContractManagementPanel";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocumentosContrato } from "@/components/contratos/DocumentosContrato";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, Plus, Calendar, CalendarPlus, CalendarClock, FileSpreadsheet, Building2, Wallet, TrendingUp, AlertTriangle, Activity, Trash2, Pencil, Lock, Unlock } from "lucide-react";
import { toast } from "sonner";
import { compareQqp } from "@/lib/compare-qqp";
import { summarizeMeasurementDeductions } from "@/lib/measurement-deductions";
const HistoricoContrato = lazy(() => import("@/components/contratos/HistoricoContrato").then((m) => ({ default: m.HistoricoContrato })));
const QqpImportDialog = lazy(() => import("@/components/QqpImportDialog").then((m) => ({ default: m.QqpImportDialog })));
const CcImportDialog = lazy(() => import("@/components/CcImportDialog").then((m) => ({ default: m.CcImportDialog })));
const ContractRulesTab = lazy(() => import("@/components/ContractRulesTab").then((m) => ({ default: m.ContractRulesTab })));
const HydroContractPanel = lazy(() => import("@/components/HydroContractPanel").then((m) => ({ default: m.HydroContractPanel })));
import { ContractRaciFlowCard } from "@/components/ContractRaciFlowCard";
import { Download, Fuel } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const ContractAuditTimeline = lazy(() =>
  import("@/components/ContractAuditTimeline").then((module) => ({ default: module.ContractAuditTimeline })),
);
const HeAuditPanel = lazy(() =>
  import("@/components/HeAuditPanel").then((module) => ({ default: module.HeAuditPanel })),
);
const WaterfallCard = lazy(() =>
  import("@/components/WaterfallCard").then((module) => ({ default: module.WaterfallCard })),
);

export const Route = createFileRoute("/_app/contratos/$id")({
  component: Page,
  head: () => ({ meta: [
    { title: "Contrato e medições | Norauto" },
    { name: "description", content: "Acompanhe o contrato, suas medições e os valores registrados de glosa e SLA na Norauto." },
    { property: "og:title", content: "Contrato e medições | Norauto" },
    { property: "og:description", content: "Medições, glosas e SLA registrados por contrato na Norauto." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const fmtDateBr = (value: string | null | undefined) => {
  if (!value) return "—";
  const [year, month, day] = String(value).split("-").map(Number);
  if (!year || !month || !day) return String(value);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
};
const buildMeasurementPeriod = (baseDate = new Date()) => {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const day = baseDate.getDate();
  const competenceDate = day >= 16 ? new Date(year, month + 1, 1) : new Date(year, month, 1);
  const competencia = competenceDate.toLocaleString("pt-BR", { month: "short" }).replace(".", "").toUpperCase() + "/" + competenceDate.getFullYear();
  const periodo_inicio = `${competenceDate.getFullYear()}-${String(competenceDate.getMonth()).padStart(2, "0")}-16`;
  const periodo_fim = `${competenceDate.getFullYear()}-${String(competenceDate.getMonth() + 1).padStart(2, "0")}-15`;
  return { competencia, periodo_inicio, periodo_fim };
};
const LOCKED_STATUSES = new Set(["em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor", "aprovado"]);
const isMeasurementLocked = (status: string | null | undefined) => LOCKED_STATUSES.has(String(status ?? ""));

// Converte competência (ex.: "DEZ/2026" ou "DEZ/26") em período da medição
// seguindo a convenção do projeto: dia 16 do mês ANTERIOR → dia 15 do mês da competência.
const MESES_PT = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
function competenciaToPeriod(comp: string): { periodo_inicio: string; periodo_fim: string } | null {
  const s = String(comp ?? "").trim().toUpperCase();
  const m = s.match(/^([A-ZÇ]{3})[\/-](\d{2}|\d{4})$/);
  if (!m) return null;
  const monthIdx = MESES_PT.indexOf(m[1]);
  if (monthIdx < 0) return null;
  let year = parseInt(m[2], 10);
  if (year < 100) year = 2000 + year;
  const inicio = new Date(year, monthIdx - 1, 16); // mês anterior, dia 16
  const fim = new Date(year, monthIdx, 15);        // mês da competência, dia 15
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    periodo_inicio: `${inicio.getFullYear()}-${pad(inicio.getMonth() + 1)}-${pad(inicio.getDate())}`,
    periodo_fim: `${fim.getFullYear()}-${pad(fim.getMonth() + 1)}-${pad(fim.getDate())}`,
  };
}

function Page() {
  const { id } = Route.useParams();
  const { isAnyRole } = useAuth();
  const { pode } = usePermissoes();
  const canEdit = isAnyRole(["admin", "gestor"]) && pode("contratos", "editar");
  const qc = useQueryClient();
  const [openQqp, setOpenQqp] = useState(false);
  const [openCc, setOpenCc] = useState(false);
  const [editingCc, setEditingCc] = useState<any | null>(null);

  const { data: contract } = useQuery({
    queryKey: ["contract", id],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: qqp = [] } = useQuery({
    queryKey: ["qqp", id],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("qqp_items").select("*").eq("contract_id", id);
      return [...(data ?? [])].sort((a, b) => compareQqp(a.linha, b.linha));
    },
  });

  // Agregação feita no banco (RPC) — antes baixávamos TODOS os itens de medição
  // do contrato (milhares de linhas) só para somar no cliente.
  const { data: execAgg = {} } = useQuery({
    queryKey: ["qqp-exec", id],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("qqp_exec_agg", { _contract: id });
      if (error) throw error;
      const agg: Record<string, { qtd: number; valor: number; qtdGlosa: number; valorGlosa: number }> = {};
      for (const row of data ?? []) {
        agg[row.qqp_item_id as string] = {
          qtd: Number(row.qtd), valor: Number(row.valor),
          qtdGlosa: Number(row.qtd_glosa), valorGlosa: Number(row.valor_glosa),
        };
      }
      return agg;
    },
  });

  const { data: ccs = [] } = useQuery({
    queryKey: ["ccs"],
    staleTime: 10 * 60_000,
    queryFn: async () => (await supabase.from("cost_centers").select("*").order("codigo")).data ?? [],
  });

  const { data: measurements = [] } = useQuery({
    queryKey: ["measurements", id],
    staleTime: 2 * 60_000,
    queryFn: async () => (await supabase.from("measurements").select("*").eq("contract_id", id).order("periodo_inicio", { ascending: false })).data ?? [],
  });

  const nextMeasurementPeriod = useMemo(() => buildMeasurementPeriod(), []);
  const deductions = useMemo(() => summarizeMeasurementDeductions(measurements), [measurements]);
  const dailyDeductionLabel = ["4600010857", "4600012767"].includes(String(contract?.cod_sap)) ||
    ["4600010857", "4600012767"].includes(String(contract?.numero_contrato))
    ? "Glosa de diárias" : "Glosa de itens";
  const fmtDeduction = (value: number) => value.toLocaleString("pt-BR", {
    style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3,
  });

  const runProvision = useServerFn(provisionMeasurements);
  const provision = useMutation({
    mutationFn: async () => await runProvision({ data: { contractId: id } }),
    onSuccess: (r) => {
      toast.success(
        r.totalCriadas > 0
          ? `${r.totalCriadas} competência(s) aprovisionada(s) como pendentes`
          : "Nenhuma competência pendente para aprovisionar"
      );
      qc.invalidateQueries({ queryKey: ["measurements", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const pendentes = useMemo(
    () => measurements.filter((m: any) => m.status !== "aprovado" && Number(m.valor_bruto ?? 0) === 0).length,
    [measurements]
  );


  const addQqp = useMutation({
    mutationFn: async (f: FormData) => {
      const o = Object.fromEntries(f);
      const { error } = await supabase.from("qqp_items").insert({
        contract_id: id, linha: String(o.linha), descricao: String(o.descricao),
        unidade: String(o.unidade), preco_unitario: Number(o.preco_unitario),
        quantidade_contratada: Number(o.quantidade_contratada || 0),
        conta_contabil: String(o.conta_contabil || ""),
        tipo: String(o.tipo || "S"),
        quantidade_aditivo: Number(o.quantidade_aditivo || 0),
        preco_unitario_aditivo: o.preco_unitario_aditivo ? Number(o.preco_unitario_aditivo) : null,
        vigencia_competencia: o.vigencia_competencia ? String(o.vigencia_competencia).trim().toUpperCase() : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["qqp", id] }); setOpenQqp(false); toast.success("Item adicionado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateQqp = useMutation({
    mutationFn: async (input: { id: string; patch: Partial<{ tipo: string; linha: string; descricao: string; unidade: string; quantidade_contratada: number; preco_unitario: number; quantidade_aditivo: number; preco_unitario_aditivo: number | null; conta_contabil: string | null; vigencia_competencia: string | null }> }) => {
      const { error } = await supabase.from("qqp_items").update(input.patch).eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["qqp", id] }); toast.success("Item atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteQqp = useMutation({
    mutationFn: async (qqpId: string) => {
      const { error } = await supabase.from("qqp_items").delete().eq("id", qqpId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["qqp", id] }); toast.success("Item removido"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkUpdateQqpCompetencia = useMutation({
    mutationFn: async (input: { ids: string[]; vigencia_competencia: string | null }) => {
      const { error } = await supabase
        .from("qqp_items")
        .update({ vigencia_competencia: input.vigencia_competencia })
        .in("id", input.ids);
      if (error) throw error;
      return input.ids.length;
    },
    onSuccess: (n) => { qc.invalidateQueries({ queryKey: ["qqp", id] }); toast.success(`${n} ite${n === 1 ? "m atualizado" : "ns atualizados"}`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const addCc = useMutation({
    mutationFn: async (f: FormData) => {
      const o = Object.fromEntries(f);
      const { error } = await supabase.from("cost_centers").insert({
        codigo: String(o.codigo),
        descricao: String(o.descricao),
        categoria: o.categoria ? String(o.categoria) : null,
        gg: o.gg ? String(o.gg) : null,
        ga: o.ga ? String(o.ga) : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ccs"] }); setOpenCc(false); toast.success("CC adicionado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateCc = useMutation({
    mutationFn: async (input: { id: string; codigo: string; descricao: string; categoria: string | null; gg: string | null; ga: string | null; ativo: boolean }) => {
      const { error } = await supabase.from("cost_centers").update({
        codigo: input.codigo,
        descricao: input.descricao,
        categoria: input.categoria,
        gg: input.gg,
        ga: input.ga,
        ativo: input.ativo,
      }).eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ccs"] }); setEditingCc(null); toast.success("CC atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteCc = useMutation({
    mutationFn: async (ccId: string) => {
      const { error } = await supabase.from("cost_centers").delete().eq("id", ccId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ccs"] }); toast.success("CC removido"); },
    onError: (e: Error) => toast.error(e.message),
  });


  const newMeasurement = useMutation({
    mutationFn: async () => {
      const { competencia, periodo_inicio, periodo_fim } = buildMeasurementPeriod();
      const { data, error } = await supabase.from("measurements").insert({
        contract_id: id, competencia, periodo_inicio, periodo_fim,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["measurements", id] }); toast.success(`Medição ${d.competencia} criada`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMeasurement = useMutation({
    mutationFn: async (measurementId: string) => {
      const { error } = await supabase.from("measurements").delete().eq("id", measurementId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements", id] });
      toast.success("Medição excluída");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMeasurement = useMutation({
    mutationFn: async (input: { id: string; competencia: string; periodo_inicio: string; periodo_fim: string }) => {
      const { error } = await supabase
        .from("measurements")
        .update({
          competencia: input.competencia,
          periodo_inicio: input.periodo_inicio,
          periodo_fim: input.periodo_fim,
        })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements", id] });
      toast.success("Período atualizado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reopenMeasurement = useMutation({
    mutationFn: async (measurementId: string) => {
      const motivo = await pedirMotivo("Motivo para reabrir a medição (fica registrado no histórico):");
      if (!motivo) throw new Error("Reabertura cancelada: informe o motivo.");
      await changeMeasurementStatus(measurementId, "rascunho", motivo);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements", id] });
      toast.success("Medição reaberta — voltou para rascunho");
    },
    onError: (e: Error) => toast.error(e.message),
  });


  if (!contract) return <Carregando pagina />;

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:items-center sm:gap-4">
        <Link to="/contratos" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Contratos</Link>
        <Button variant="outline" size="sm" asChild className="ml-auto"><Link to="/contratos/repactuacao" search={{ contrato: id }}><Fuel className="mr-2 h-4 w-4" />Repactuação de combustível</Link></Button>
        {canEdit && (
          <div className="flex flex-col items-end gap-2">
            <Button onClick={() => newMeasurement.mutate()} disabled={newMeasurement.isPending}>+ Nova Medição</Button>
            <p className="text-right text-xs text-muted-foreground">
              Próximo período: {fmtDateBr(nextMeasurementPeriod.periodo_inicio)} a {fmtDateBr(nextMeasurementPeriod.periodo_fim)}
            </p>
          </div>
        )}
      </div>

      <CabecalhoModulo titulo={contract.contratada ?? contract.numero_contrato} descricao={contract.numero_contrato ? <>Contrato {contract.numero_contrato}</> : undefined} />

      <Suspense fallback={null}><HydroContractPanel contract={contract} qqp={qqp} ccs={ccs} measurements={measurements} execAgg={execAgg} /></Suspense>

      <ContractRaciFlowCard contract={contract} measurements={measurements} />

      <ContractBillingFronts contractId={id} contractCnpj={contract.cnpj} />


      <Tabs defaultValue="gestao">
        <TabsList className="flex w-full flex-wrap gap-1 sm:w-auto">
          <TabsTrigger value="gestao">Gestão e saldo</TabsTrigger>
          <TabsTrigger value="qqp">Tabela QQP</TabsTrigger>
          <TabsTrigger value="cc">Centros de Custo</TabsTrigger>
          <TabsTrigger value="med">Medições ({measurements.length})</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="regras">Regras</TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
          <TabsTrigger value="documentos">Documentos do contrato</TabsTrigger>
        </TabsList>
        <TabsContent value="documentos">
          <DocumentosContrato contractId={id} />
        </TabsContent>
        <TabsContent value="gestao">
          <ContractManagementPanel contract={contract} />
        </TabsContent>

        <TabsContent value="qqp">
          <Card className="p-3">
            {canEdit && (
              <div className="flex flex-wrap items-center">
                <Dialog open={openQqp} onOpenChange={setOpenQqp}>
                  <DialogTrigger asChild><Button size="sm" className="mb-3"><Plus className="mr-1 h-4 w-4" />Adicionar item</Button></DialogTrigger>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader><DialogTitle>Item QQP</DialogTitle></DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); addQqp.mutate(new FormData(e.currentTarget)); }} className="grid grid-cols-3 gap-3">
                      <div><Label>Tipo</Label>
                        <NativeSelect name="tipo" defaultValue="S" className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                          <option value="S">S - Serviço</option>
                          <option value="D">D - Despesa</option>
                        </NativeSelect>
                      </div>
                      <div><Label>Item SAP / Linha</Label><Input name="linha" required /></div>
                      <div><Label>Unidade</Label><Input name="unidade" required /></div>
                      <div className="col-span-3"><Label>Descrição</Label><Input name="descricao" required /></div>
                      <div><Label>Qtd contrato</Label><Input name="quantidade_contratada" type="number" step="0.001" defaultValue={0} /></div>
                      <div><Label>Preço unit. (R$)</Label><Input name="preco_unitario" type="number" step="0.0001" required /></div>
                      <div><Label>Conta contábil</Label><Input name="conta_contabil" /></div>
                      <div><Label>Qtd aditivo</Label><Input name="quantidade_aditivo" type="number" step="0.001" defaultValue={0} /></div>
                      <div><Label>Preço unit. aditivo (R$)</Label><Input name="preco_unitario_aditivo" type="number" step="0.0001" /></div>
                      <div><Label>Vigência (a partir da competência)</Label><Input name="vigencia_competencia" placeholder="MAI/2026" /></div>
                      <div className="col-span-3 flex justify-end"><Button type="submit">Salvar</Button></div>
                    </form>
                  </DialogContent>
                </Dialog>
                <Suspense fallback={null}><QqpImportDialog contractId={id} /></Suspense>
              </div>
            )}
            <QqpConsolidatedTable
              qqp={qqp}
              execAgg={execAgg}
              canEdit={canEdit}
              onUpdate={(id, patch) => updateQqp.mutate({ id, patch })}
              onDelete={(id) => deleteQqp.mutate(id)}
              onBulkUpdateCompetencia={(ids, comp) => bulkUpdateQqpCompetencia.mutate({ ids, vigencia_competencia: comp })}
              updating={updateQqp.isPending || bulkUpdateQqpCompetencia.isPending}
            />
          </Card>
        </TabsContent>
        <TabsContent value="cc">
          <Card className="p-4">
            {canEdit && (
              <div className="flex flex-wrap items-center">
                <Dialog open={openCc} onOpenChange={setOpenCc}>
                  <DialogTrigger asChild><Button size="sm" className="mb-3"><Plus className="mr-1 h-4 w-4" />Adicionar CC</Button></DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Centro de Custo</DialogTitle></DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); addCc.mutate(new FormData(e.currentTarget)); }} className="grid grid-cols-2 gap-3">
                      <div><Label>Código</Label><Input name="codigo" required /></div>
                      <div><Label>Categoria</Label><Input name="categoria" /></div>
                      <div className="col-span-2"><Label>Descrição</Label><Input name="descricao" required /></div>
                      <div><Label>GG</Label><Input name="gg" /></div>
                      <div><Label>GA</Label><Input name="ga" /></div>
                      <div className="col-span-2 flex justify-end"><Button type="submit">Salvar</Button></div>
                    </form>
                  </DialogContent>
                </Dialog>
                <Suspense fallback={null}><CcImportDialog contractId={id} /></Suspense>
              </div>
            )}
            <Table>
              <TableHeader><TableRow><TableHead>Código</TableHead><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead><TableHead>GG</TableHead><TableHead>GA</TableHead><TableHead>Status</TableHead>{canEdit && <TableHead className="text-right">Ações</TableHead>}</TableRow></TableHeader>
              <TableBody>
                {ccs.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono">{c.codigo}</TableCell>
                    <TableCell>{c.descricao}</TableCell>
                    <TableCell>{c.categoria ?? "—"}</TableCell>
                    <TableCell>{c.gg ?? "—"}</TableCell>
                    <TableCell>{c.ga ?? "—"}</TableCell>
                    <TableCell>{c.ativo ? "Ativo" : "Inativo"}</TableCell>
                    {canEdit && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditingCc(c)} title="Editar / Corrigir">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="ghost" title="Excluir">
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Excluir centro de custo?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  O CC <b>{c.codigo}</b> — {c.descricao} será removido. Rateios já registrados que referenciam esse código continuarão exibindo o código, mas perderão o vínculo com o cadastro.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => deleteCc.mutate(c.id)}>Excluir</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {ccs.length === 0 && <TableRow><TableCell colSpan={canEdit ? 7 : 6} className="text-center text-muted-foreground">Nenhum centro de custo</TableCell></TableRow>}
              </TableBody>
            </Table>

            <Dialog open={!!editingCc} onOpenChange={(o) => !o && setEditingCc(null)}>
              <DialogContent>
                <DialogHeader><DialogTitle>Corrigir / Editar Centro de Custo</DialogTitle></DialogHeader>
                {editingCc && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      updateCc.mutate({
                        id: editingCc.id,
                        codigo: String(f.get("codigo") ?? "").trim(),
                        descricao: String(f.get("descricao") ?? "").trim(),
                        categoria: f.get("categoria") ? String(f.get("categoria")).trim() : null,
                        gg: f.get("gg") ? String(f.get("gg")).trim() : null,
                        ga: f.get("ga") ? String(f.get("ga")).trim() : null,
                        ativo: f.get("ativo") === "on",
                      });
                    }}
                    className="grid grid-cols-2 gap-3"
                  >
                    <div><Label>Código</Label><Input name="codigo" defaultValue={editingCc.codigo ?? ""} required /></div>
                    <div><Label>Categoria</Label><Input name="categoria" defaultValue={editingCc.categoria ?? ""} /></div>
                    <div className="col-span-2"><Label>Descrição</Label><Input name="descricao" defaultValue={editingCc.descricao ?? ""} required /></div>
                    <div><Label>GG</Label><Input name="gg" defaultValue={editingCc.gg ?? ""} /></div>
                    <div><Label>GA</Label><Input name="ga" defaultValue={editingCc.ga ?? ""} /></div>
                    <label className="col-span-2 flex items-center gap-2 text-sm">
                      <input type="checkbox" name="ativo" defaultChecked={!!editingCc.ativo} />
                      Ativo
                    </label>
                    <div className="col-span-2 flex justify-end gap-2">
                      <Button type="button" variant="outline" onClick={() => setEditingCc(null)}>Cancelar</Button>
                      <Button type="submit" disabled={updateCc.isPending}>Salvar</Button>
                    </div>
                  </form>
                )}
              </DialogContent>
            </Dialog>

          </Card>
        </TabsContent>
        <TabsContent value="med" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <KpiCard icon={Calendar} label={dailyDeductionLabel} value={fmtDeduction(deductions.glosa)} hint={`${measurements.length} medições · valores registrados`} accent={deductions.glosa > 0 ? "danger" : "neutral"} />
            <KpiCard icon={Activity} label="SLA" value={fmtDeduction(deductions.sla)} hint="Glosa de SLA registrada" accent={deductions.sla > 0 ? "warning" : "neutral"} />
            <KpiCard icon={Wallet} label="Total de glosas" value={fmtDeduction(deductions.total)} hint={`${dailyDeductionLabel} + SLA`} accent="primary" />
          </div>
          {(String(contract?.numero_contrato ?? "").includes("4600011880") ||
            String((contract as any)?.cod_sap ?? "").includes("4600011880") ||
            /araujo|araújo/i.test(String(contract?.contratada ?? ""))) && (
            <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando auditoria de horas…</Card>}>
              <HeAuditPanel contractId={id} />
            </Suspense>
          )}
          <Card className="p-4">

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 font-bold uppercase tracking-wider text-destructive">
                  <AlertTriangle className="h-3 w-3" /> {pendentes} pendente(s)
                </span>
                <span className="text-muted-foreground">
                  Competências sem valores lançados aparecem em vermelho — aguardando inclusão de informações e fechamento.
                </span>
              </div>
              {canEdit && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={provision.isPending}
                  onClick={() => provision.mutate()}
                  title="Cria todas as competências mensais (16→15) faltantes desde o início do contrato, como pendentes"
                >
                  <CalendarPlus className="mr-2 h-4 w-4" />
                  {provision.isPending ? "Aprovisionando…" : "Gerar aprovisionamento"}
                </Button>
              )}
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>Competência</TableHead><TableHead>Período</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Bruto</TableHead><TableHead className="text-right whitespace-nowrap">{dailyDeductionLabel}</TableHead><TableHead className="text-right">SLA</TableHead><TableHead className="text-right">Líquido</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {measurements.map((m) => {
                  const locked = isMeasurementLocked(m.status);
                  const pendente = m.status !== "aprovado" && Number(m.valor_bruto ?? 0) === 0;

                  const diff = Number(m.valor_liquido || 0) - Number(m.valor_bruto || 0);
                  const diffClass =
                    Math.abs(diff) < 0.005
                      ? "text-success"
                      : diff < 0
                        ? "text-destructive"
                        : "text-accent";
                  return (
                  <TableRow key={m.id} className={pendente ? "bg-destructive/5 hover:bg-destructive/10" : undefined}>
                    <TableCell className={pendente ? "font-medium text-destructive" : "font-medium"}>
                      <div className="flex flex-col gap-1">
                        <span>{m.competencia}</span>
                        {pendente && (
                          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-destructive">
                            <AlertTriangle className="h-3 w-3" /> Pendente
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{fmtDateBr(m.periodo_inicio)} a {fmtDateBr(m.periodo_fim)}</TableCell>
                    <TableCell><StatusBadge status={m.status} /></TableCell>

                    <TableCell className="text-right">{fmt(Number(m.valor_bruto))}</TableCell>
                    <TableCell className={`text-right whitespace-nowrap font-mono tabular-nums ${Number(m.valor_glosa) > 0 ? "text-destructive" : "text-muted-foreground"}`}>{fmtDeduction(Number(m.valor_glosa ?? 0))}</TableCell>
                    <TableCell className={`text-right whitespace-nowrap font-mono tabular-nums ${Number(m.valor_glosa_sla) > 0 ? "text-warning" : "text-muted-foreground"}`}>{fmtDeduction(Number(m.valor_glosa_sla ?? 0))}</TableCell>
                    <TableCell className="text-right font-medium">{fmt(Number(m.valor_liquido))}</TableCell>
                    <TableCell className={`text-right font-mono font-semibold tabular-nums ${diffClass}`}>
                      {Math.abs(diff) < 0.005 ? fmt(0) : `${diff > 0 ? "+" : ""}${fmt(diff)}`}
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Link to="/medicoes/$id" params={{ id: m.id }} className="text-primary text-sm hover:underline">Abrir</Link>
                        {canEdit && (
                          locked ? (
                            <>
                              <span
                                className="inline-flex items-center gap-1 rounded-md border border-muted px-2 py-1 text-xs text-muted-foreground"
                                title="Medição fechada/validada — clique em Reabrir para destravar"
                              >
                                <Lock className="h-3 w-3" /> Bloqueada
                              </span>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-xs text-primary hover:text-primary"
                                    disabled={reopenMeasurement.isPending}
                                    aria-label={`Reabrir medição ${m.competencia}`}
                                  >
                                    <Unlock className="h-3.5 w-3.5" /> Reabrir
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Reabrir medição {m.competencia}?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      O status volta para <b>Rascunho</b> e o fornecedor poderá editar novamente os lançamentos.
                                      Use apenas para corrigir erros já aprovados.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => reopenMeasurement.mutate(m.id)}>
                                      Reabrir
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </>
                          ) : (
                            <>
                              <EditPeriodDialog
                                measurement={m}
                                onSave={(payload) => updateMeasurement.mutate({ id: m.id, ...payload })}
                                pending={updateMeasurement.isPending}
                              />
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="text-destructive hover:text-destructive"
                                    aria-label={`Excluir medição ${m.competencia}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Excluir medição?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Essa ação remove a medição {m.competencia} e todos os lançamentos vinculados a ela.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                      onClick={() => deleteMeasurement.mutate(m.id)}
                                    >
                                      Excluir
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </>
                          )
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })}
                {measurements.length === 0 && <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">Nenhuma medição</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
        <TabsContent value="timeline">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando timeline…</Card>}>
            <ContractAuditTimeline contractId={id} contractLabel={`${contract.numero_contrato} · ${contract.contratada}`} />
          </Suspense>
        </TabsContent>
        <TabsContent value="regras">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>}><ContractRulesTab contractId={id} /></Suspense>
        </TabsContent>
        <TabsContent value="historico">
          <Suspense fallback={<Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>}><HistoricoContrato contractId={id} /></Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-lg font-semibold">{value}</div>
    </Card>
  );
}

function safeDate(d: string | null | undefined) {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt;
}
function fmtDate(d: Date | null) { return d ? d.toLocaleDateString("pt-BR") : "—"; }
function daysBetween(a: Date, b: Date) { return Math.round((b.getTime() - a.getTime()) / 86400000); }

type ExecAggT = Record<string, { qtd: number; valor: number; qtdGlosa: number; valorGlosa: number }>;

function KpiSummary({ contract, qqp, ccs, measurements, execAgg }: { contract: any; qqp: any[]; ccs: any[]; measurements: any[]; execAgg: ExecAggT }) {
  const inicio = safeDate(contract.data_inicio);
  const venc = safeDate(contract.data_vencimento);
  const hoje = new Date();
  const diasRestantes = venc ? daysBetween(hoje, venc) : null;
  const duracaoTotal = inicio && venc ? daysBetween(inicio, venc) : null;
  const decorridos = inicio ? Math.max(0, daysBetween(inicio, hoje)) : null;
  const pctTempo = duracaoTotal && duracaoTotal > 0 && decorridos !== null ? Math.min(100, (decorridos / duracaoTotal) * 100) : null;

  const valorContrato = qqp.reduce((s, q) => s + Number(q.quantidade_contratada || 0) * Number(q.preco_unitario || 0), 0);
  const valorAditivo = qqp.reduce((s, q) => {
    const puA = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : Number(q.preco_unitario || 0);
    return s + Number(q.quantidade_aditivo || 0) * puA;
  }, 0);
  const valorTotal = valorContrato + valorAditivo;
  const valorExecutado = Object.values(execAgg).reduce((s, e) => s + e.valor, 0);
  const valorGlosa = Object.values(execAgg).reduce((s, e) => s + e.valorGlosa, 0);
  const pctExec = valorTotal > 0 ? (valorExecutado / valorTotal) * 100 : null;
  const saldo = valorTotal - valorExecutado;

  const medsPendentes = measurements.filter((m) => !["aprovado", "rejeitado"].includes(m.status)).length;
  const medsAprovadas = measurements.filter((m) => m.status === "aprovado").length;

  const vencStatus = diasRestantes === null ? "neutral" : diasRestantes < 0 ? "danger" : diasRestantes <= 60 ? "warning" : "ok";
  const vencHint = diasRestantes === null ? "" : diasRestantes < 0 ? `Vencido há ${Math.abs(diasRestantes)} dias` : `Faltam ${diasRestantes} dias`;

  const [exporting, setExporting] = useState(false);
  const handleExportDeck = async () => {
    setExporting(true);
    try {
      // Busca rateios por CC de todas as medições do contrato
      const measIds = measurements.map((m) => m.id);
      let ccBreakdown: Array<{ label: string; sublabel?: string; value: number }> = [];
      if (measIds.length > 0) {
        const { data: allocs } = await supabase
          .from("allocations")
          .select("cost_center_codigo,cost_center_descricao,subtotal")
          .in("measurement_id", measIds);
        const map = new Map<string, { label: string; sublabel?: string; value: number }>();
        (allocs ?? []).forEach((a: any) => {
          const key = a.cost_center_codigo || "— sem CC —";
          const cur = map.get(key) ?? { label: key, sublabel: a.cost_center_descricao || undefined, value: 0 };
          cur.value += Number(a.subtotal || 0);
          map.set(key, cur);
        });
        ccBreakdown = Array.from(map.values());
      }
      const { generateContractDeck } = await import("@/lib/pptx-export");
      await generateContractDeck({
        contract,
        totals: {
          valorContratado: valorTotal,
          valorExecutado,
          valorGlosa,
          saldo: Math.max(0, valorTotal - valorExecutado - valorGlosa),
          pctExec,
          medsAprovadas,
          medsPendentes,
        },
        measurements: measurements.map((m: any) => ({
          competencia: m.competencia,
          valor_bruto: Number(m.valor_bruto || 0),
          valor_liquido: Number(m.valor_liquido || 0),
          valor_glosa: Number(m.valor_glosa || 0),
          valor_glosa_sla: Number(m.valor_glosa_sla || 0),
          status: m.status,
        })),
        ccBreakdown,
      });
      toast.success("Relatório PPTX gerado");
    } catch (e: any) {
      toast.error("Falha ao gerar PPTX: " + (e?.message ?? e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <Button variant="outline" size="sm" onClick={handleExportDeck} disabled={exporting}>
          <Download className="mr-2 h-4 w-4" />
          {exporting ? "Gerando PPTX…" : "Exportar relatório executivo (PPTX)"}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <KpiCard icon={Wallet} label="Valor do contrato" value={fmt(valorTotal)} hint={valorAditivo > 0 ? `+${fmt(valorAditivo)} aditivo` : "Sem aditivos"} accent="primary" />
        <KpiCard icon={TrendingUp} label="Executado" value={fmt(valorExecutado)} hint={pctExec !== null ? `${pctExec.toFixed(1)}% do contrato` : "—"} progress={pctExec} accent="success" />
        <KpiCard icon={Activity} label="Saldo a executar" value={fmt(Math.max(0, saldo))} hint={`${medsAprovadas} medições aprovadas`} accent="gold" />
        <KpiCard icon={AlertTriangle} label="Glosas aplicadas" value={fmt(valorGlosa)} hint={valorExecutado > 0 ? `${((valorGlosa / valorExecutado) * 100).toFixed(1)}% do executado` : "—"} accent={valorGlosa > 0 ? "danger" : "neutral"} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <KpiCard icon={Calendar} label="Vigência" value={`${fmtDate(inicio)} → ${fmtDate(venc)}`} hint={pctTempo !== null ? `${pctTempo.toFixed(0)}% do prazo decorrido` : "Datas não informadas"} progress={pctTempo} small accent="neutral" />
        <KpiCard icon={CalendarClock} label="Vencimento" value={vencHint || fmtDate(venc)} hint={fmtDate(venc)} small accent={vencStatus as any} />
        <KpiCard icon={FileSpreadsheet} label="Itens QQP" value={String(qqp.length)} hint={`${medsPendentes} medições pendentes`} small accent="neutral" />
        <KpiCard icon={Building2} label="Centros de Custo" value={String(ccs.length)} hint={`${measurements.length} medições no total`} small accent="neutral" />
      </div>
      <Suspense fallback={<Card className="h-60 p-6 text-sm text-muted-foreground">Carregando gráfico…</Card>}>
        <WaterfallCard
          title="Execução do Contrato"
          subtitle="Como o valor contratado se distribui entre executado, glosas e saldo a executar"
          steps={[
            { label: "Contratado", value: valorTotal, type: "start" },
            { label: "Executado", value: -valorExecutado },
            { label: "Glosas", value: -valorGlosa },
            { label: "Saldo", value: Math.max(0, valorTotal - valorExecutado - valorGlosa), type: "total" },
          ]}
          height={240}
        />
      </Suspense>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, hint, progress, accent = "neutral", small }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint?: string; progress?: number | null; accent?: "primary" | "success" | "gold" | "danger" | "warning" | "ok" | "neutral"; small?: boolean }) {
  const accentMap: Record<string, string> = {
    primary: "text-primary bg-primary/10",
    success: "text-success bg-success/10",
    gold: "text-gold bg-gold/10",
    danger: "text-destructive bg-destructive/10",
    warning: "text-warning bg-warning/15",
    ok: "text-success bg-success/10",
    neutral: "text-muted-foreground bg-muted",
  };
  const barColor = accent === "danger" ? "bg-destructive" : accent === "warning" ? "bg-warning" : accent === "success" ? "bg-success" : "bg-primary";
  return (
    <Card className="overflow-hidden p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-3xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className={`mt-1 break-words font-display font-semibold leading-tight ${small ? "text-base" : "text-lg sm:text-xl"}`}>{value}</div>
          {hint && <div className="mt-1 text-2xs text-muted-foreground">{hint}</div>}
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${accentMap[accent]}`}><Icon className="h-4 w-4" /></div>
      </div>
      {progress !== undefined && progress !== null && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
    </Card>
  );
}


export function StatusBadge({ status }: { status: string }) {
  return <Status dominio="medicao" valor={status} />;
}

const num = (n: number, d = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

type ExecAgg = Record<string, { qtd: number; valor: number; qtdGlosa: number; valorGlosa: number }>;

function Farol({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-muted-foreground">—</span>;
  const color = pct < 100 ? "bg-success" : pct <= 105 ? "bg-warning" : "bg-destructive";
  return <span className={`inline-block h-3 w-3 rounded-full ${color}`} title={`${pct.toFixed(0)}%`} />;
}

function QqpConsolidatedTable({
  qqp,
  execAgg,
  canEdit = false,
  onUpdate,
  onDelete,
  onBulkUpdateCompetencia,
  updating = false,
}: {
  qqp: any[];
  execAgg: ExecAgg;
  canEdit?: boolean;
  onUpdate?: (id: string, patch: any) => void;
  onDelete?: (id: string) => void;
  onBulkUpdateCompetencia?: (ids: string[], vigencia_competencia: string | null) => void;
  updating?: boolean;
}) {
  const [editing, setEditing] = useState<any | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkComp, setBulkComp] = useState("");
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSelected = qqp.length > 0 && qqp.every((q) => selected.has(q.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(qqp.map((q) => q.id)));
  const totals = qqp.reduce(
    (a, q) => {
      const pu = Number(q.preco_unitario);
      const puA = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : pu;
      const qC = Number(q.quantidade_contratada);
      const qA = Number(q.quantidade_aditivo);
      const ex = execAgg[q.id] ?? { qtd: 0, valor: 0, qtdGlosa: 0, valorGlosa: 0 };
      a.contrato += qC * pu;
      a.aditivo += qA * puA;
      a.exec += ex.valor;
      a.glosa += ex.valorGlosa;
      a.consol += (qC + qA) * puA;
      return a;
    },
    { contrato: 0, aditivo: 0, exec: 0, glosa: 0, consol: 0 },
  );

  const colCount = canEdit ? 20 : 18;

  return (
    <div className="overflow-x-auto">
      {canEdit && (
        <div className="mb-2 flex items-center gap-3 text-xs">
          <span className="text-muted-foreground">
            {selected.size > 0 ? `${selected.size} selecionado${selected.size === 1 ? "" : "s"}` : "Selecione linhas para ações em massa"}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={selected.size === 0 || updating}
            onClick={() => { setBulkComp(""); setBulkOpen(true); }}
          >
            <CalendarClock className="mr-1 h-3.5 w-3.5" />
            Alterar competência…
          </Button>
          {selected.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
          )}
        </div>
      )}
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b bg-muted/40 text-muted-foreground">
            {canEdit && (
              <th rowSpan={2} className="p-2 text-center">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
              </th>
            )}
            <th rowSpan={2} className="p-2 text-left">Tipo</th>
            <th rowSpan={2} className="p-2 text-left">Item SAP</th>
            <th rowSpan={2} className="p-2 text-left">Descrição</th>
            <th rowSpan={2} className="p-2">Un.</th>
            <th colSpan={3} className="border-l p-2 text-center">Contrato</th>
            <th colSpan={3} className="border-l p-2 text-center">Aditivo</th>
            <th colSpan={4} className="border-l p-2 text-center">Execução</th>
            <th colSpan={2} className="border-l p-2 text-center">SLA</th>
            <th colSpan={3} className="border-l p-2 text-center">Contrato + Aditivo</th>
            {canEdit && <th rowSpan={2} className="border-l p-2 text-center">Ações</th>}
          </tr>
          <tr className="border-b bg-muted/30 text-3xs uppercase text-muted-foreground">
            <th className="border-l p-1 text-right">Quant.</th><th className="p-1 text-right">PU (R$)</th><th className="p-1 text-right">Total (R$)</th>
            <th className="border-l p-1 text-right">Quant.</th><th className="p-1 text-right">PU (R$)</th><th className="p-1 text-right">Total (R$)</th>
            <th className="border-l p-1 text-right">Qtd Total</th><th className="p-1 text-right">Total (R$)</th><th className="p-1 text-right">%</th><th className="p-1 text-center">Farol</th>
            <th className="border-l p-1 text-right">Qtd Glosa</th><th className="p-1 text-right">Total (R$)</th>
            <th className="border-l p-1 text-right">Quant.</th><th className="p-1 text-right">PU (R$)</th><th className="p-1 text-right">Total (R$)</th>
          </tr>
        </thead>
        <tbody>
          {qqp.map((q) => {
            const pu = Number(q.preco_unitario);
            const puA = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : pu;
            const qC = Number(q.quantidade_contratada);
            const qA = Number(q.quantidade_aditivo);
            const ttC = qC * pu;
            const ttA = qA * puA;
            const ex = execAgg[q.id] ?? { qtd: 0, valor: 0, qtdGlosa: 0, valorGlosa: 0 };
            const baseQ = qC + qA;
            const pct = baseQ > 0 ? (ex.qtd / baseQ) * 100 : null;
            const qConsol = qC + qA;
            const ttConsol = qConsol * puA;
            return (
              <tr key={q.id} className={`border-b hover:bg-muted/20 ${selected.has(q.id) ? "bg-accent/10" : ""}`}>
                {canEdit && (
                  <td className="p-1 text-center">
                    <input type="checkbox" checked={selected.has(q.id)} onChange={() => toggle(q.id)} aria-label={`Selecionar ${q.linha}`} />
                  </td>
                )}
                <td className="p-1 font-mono">{q.tipo ?? "S"}</td>
                <td className="p-1 font-mono">
                  {q.linha}
                  {q.vigencia_competencia && (
                    <div className="text-3xs font-normal text-muted-foreground" title={`Válido a partir de ${q.vigencia_competencia}`}>
                      vig. {q.vigencia_competencia}
                    </div>
                  )}
                </td>
                <td className="p-1 max-w-[280px] truncate" title={q.descricao}>{q.descricao}</td>
                <td className="p-1 text-center">{q.unidade}</td>
                <td className="border-l p-1 text-right">{qC ? num(qC, 2) : "—"}</td>
                <td className="p-1 text-right">{num(pu, 2)}</td>
                <td className="p-1 text-right">{ttC ? num(ttC) : "—"}</td>
                <td className="border-l p-1 text-right">{qA ? num(qA, 2) : "—"}</td>
                <td className="p-1 text-right">{num(puA, 2)}</td>
                <td className="p-1 text-right">{ttA ? num(ttA) : "—"}</td>
                <td className="border-l p-1 text-right">{ex.qtd ? num(ex.qtd, 3) : "—"}</td>
                <td className="p-1 text-right">{ex.valor ? num(ex.valor) : "—"}</td>
                <td className="p-1 text-right">{pct !== null && ex.qtd ? `${pct.toFixed(0)}%` : "—"}</td>
                <td className="p-1 text-center">{ex.qtd ? <Farol pct={pct} /> : "—"}</td>
                <td className="border-l p-1 text-right">{ex.qtdGlosa ? num(ex.qtdGlosa, 3) : "—"}</td>
                <td className="p-1 text-right">{ex.valorGlosa ? num(ex.valorGlosa) : "—"}</td>
                <td className="border-l p-1 text-right">{qConsol ? num(qConsol, 2) : "—"}</td>
                <td className="p-1 text-right">{num(puA, 2)}</td>
                <td className="p-1 text-right">{ttConsol ? num(ttConsol) : "—"}</td>
                {canEdit && (
                  <td className="border-l p-1 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Editar" onClick={() => setEditing(q)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Remover">
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remover item QQP?</AlertDialogTitle>
                            <AlertDialogDescription>
                              {q.linha} · {q.descricao}. Esta ação não pode ser desfeita.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => onDelete?.(q.id)}>Remover</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
          {qqp.length === 0 && (
            <tr><td colSpan={colCount} className="p-6 text-center text-muted-foreground">Nenhum item QQP cadastrado</td></tr>
          )}
        </tbody>
        {qqp.length > 0 && (
          <tfoot>
            <tr className="border-t-2 bg-muted/40 font-semibold">
              <td colSpan={canEdit ? 7 : 6} className="p-2 text-right">SOMA</td>
              <td className="p-2 text-right">{num(totals.contrato)}</td>
              <td colSpan={2} className="border-l"></td>
              <td className="p-2 text-right">{num(totals.aditivo)}</td>
              <td className="border-l"></td>
              <td className="p-2 text-right">{num(totals.exec)}</td>
              <td colSpan={2}></td>
              <td className="border-l"></td>
              <td className="p-2 text-right">{num(totals.glosa)}</td>
              <td colSpan={2} className="border-l"></td>
              <td className="p-2 text-right">{num(totals.consol)}</td>
              {canEdit && <td className="border-l"></td>}
            </tr>
          </tfoot>
        )}
      </table>

      {canEdit && editing && (
        <EditQqpDialog
          item={editing}
          pending={updating}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            onUpdate?.(editing.id, patch);
            setEditing(null);
          }}
        />
      )}

      {canEdit && (
        <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Alterar competência em massa</DialogTitle>
            </DialogHeader>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const ids = Array.from(selected);
                if (!ids.length) return;
                const raw = bulkComp.trim().toUpperCase();
                const comp = raw === "" ? null : raw;
                onBulkUpdateCompetencia?.(ids, comp);
                setBulkOpen(false);
                setSelected(new Set());
              }}
            >
              <p className="text-xs text-muted-foreground">
                Aplicar a <strong>{selected.size}</strong> ite{selected.size === 1 ? "m" : "ns"} selecionado{selected.size === 1 ? "" : "s"}. Deixe em branco para limpar a vigência.
              </p>
              <div>
                <Label>Vigência (a partir da competência)</Label>
                <Input
                  value={bulkComp}
                  onChange={(e) => setBulkComp(e.target.value)}
                  placeholder="MAI/2026 (vazio = sem vigência)"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setBulkOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={updating}>Aplicar</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function EditQqpDialog({
  item,
  onClose,
  onSave,
  pending,
}: {
  item: any;
  onClose: () => void;
  onSave: (patch: any) => void;
  pending: boolean;
}) {
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar item QQP · {item.linha}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const o = Object.fromEntries(f);
            onSave({
              tipo: String(o.tipo || "S"),
              linha: String(o.linha),
              descricao: String(o.descricao),
              unidade: String(o.unidade),
              quantidade_contratada: Number(o.quantidade_contratada || 0),
              preco_unitario: Number(o.preco_unitario || 0),
              quantidade_aditivo: Number(o.quantidade_aditivo || 0),
              preco_unitario_aditivo: o.preco_unitario_aditivo ? Number(o.preco_unitario_aditivo) : null,
              conta_contabil: o.conta_contabil ? String(o.conta_contabil) : null,
              vigencia_competencia: o.vigencia_competencia ? String(o.vigencia_competencia).trim().toUpperCase() : null,
            });
          }}
          className="grid grid-cols-3 gap-3"
        >
          <div>
            <Label>Tipo</Label>
            <NativeSelect name="tipo" defaultValue={item.tipo ?? "S"} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
              <option value="S">S - Serviço</option>
              <option value="D">D - Despesa</option>
            </NativeSelect>
          </div>
          <div><Label>Item SAP / Linha</Label><Input name="linha" defaultValue={item.linha} required /></div>
          <div><Label>Unidade</Label><Input name="unidade" defaultValue={item.unidade ?? ""} required /></div>
          <div className="col-span-3"><Label>Descrição</Label><Input name="descricao" defaultValue={item.descricao ?? ""} required /></div>
          <div><Label>Qtd contrato</Label><Input name="quantidade_contratada" type="number" step="0.001" defaultValue={item.quantidade_contratada ?? 0} /></div>
          <div><Label>Preço unit. (R$)</Label><Input name="preco_unitario" type="number" step="0.0001" defaultValue={item.preco_unitario ?? 0} required /></div>
          <div><Label>Conta contábil</Label><Input name="conta_contabil" defaultValue={item.conta_contabil ?? ""} /></div>
          <div><Label>Qtd aditivo</Label><Input name="quantidade_aditivo" type="number" step="0.001" defaultValue={item.quantidade_aditivo ?? 0} /></div>
          <div><Label>Preço unit. aditivo (R$)</Label><Input name="preco_unitario_aditivo" type="number" step="0.0001" defaultValue={item.preco_unitario_aditivo ?? ""} /></div>
          <div>
            <Label>Vigência (a partir da competência)</Label>
            <Input name="vigencia_competencia" placeholder="MAI/2026" defaultValue={item.vigencia_competencia ?? ""} />
          </div>
          <div className="col-span-3 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditPeriodDialog({
  measurement,
  onSave,
  pending,
}: {
  measurement: { id: string; competencia: string; periodo_inicio: string; periodo_fim: string };
  onSave: (payload: { competencia: string; periodo_inicio: string; periodo_fim: string }) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [competencia, setCompetencia] = useState(measurement.competencia);
  const [inicio, setInicio] = useState(measurement.periodo_inicio);
  const [fim, setFim] = useState(measurement.periodo_fim);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setCompetencia(measurement.competencia);
          setInicio(measurement.periodo_inicio);
          setFim(measurement.periodo_fim);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Editar período ${measurement.competencia}`}>
          <Pencil className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar período da medição</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!competencia.trim() || !inicio || !fim) {
              toast.error("Preencha competência, início e fim");
              return;
            }
            if (inicio > fim) {
              toast.error("Início deve ser anterior ao fim");
              return;
            }
            onSave({ competencia: competencia.trim().toUpperCase(), periodo_inicio: inicio, periodo_fim: fim });
            setOpen(false);
          }}
          className="grid grid-cols-2 gap-3"
        >
          <div className="col-span-2">
            <Label>Competência</Label>
            <Input
              value={competencia}
              onChange={(e) => {
                const v = e.target.value;
                setCompetencia(v);
                // Auto-preenche início/fim quando a competência é reconhecida (ex.: "DEZ/2026").
                const p = competenciaToPeriod(v);
                if (p) {
                  setInicio(p.periodo_inicio);
                  setFim(p.periodo_fim);
                }
              }}
              placeholder="JUN/2026"
              required
            />
            <p className="mt-1 text-2xs text-muted-foreground">
              Datas de início (dia 16 do mês anterior) e fim (dia 15 do mês da competência) são preenchidas automaticamente.
            </p>
          </div>
          <div>
            <Label>Início</Label>
            <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
          </div>
          <div>
            <Label>Fim</Label>
            <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} required />
          </div>
          <div className="col-span-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending}>Salvar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
