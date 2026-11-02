import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { GripVertical, Calendar, Building2, Search, KanbanSquare, ArrowLeft, CheckSquare, X, CalendarPlus, AlertTriangle } from "lucide-react";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";
import { useServerFn } from "@tanstack/react-start";
import { provisionMeasurements } from "@/lib/provisioning.functions";
import { changeMeasurementStatus, needsReason, askReason } from "@/lib/measurement-flow";
import { PageTabs, MEDICOES_TABS } from "@/components/PageTabs";

export const Route = createFileRoute("/_app/medicoes/")({
  component: KanbanPage,
  errorComponent: ({ error, reset }) => (
    <RouteError error={error} reset={reset} title="Não foi possível carregar o kanban de medições" />
  ),
  notFoundComponent: () => <RouteNotFound title="Página de medições indisponível" />,
});

type Status =
  | "rascunho"
  | "enviado_fornecedor"
  | "em_validacao_fiscal"
  | "em_rateio_analista"
  | "aprovacao_gestor"
  | "aprovado"
  | "rejeitado";

const COLUMNS: { status: Status; label: string; hint: string; tone: string }[] = [
  { status: "rascunho", label: "Rascunho", hint: "Em preparação", tone: "bg-muted/50 border-muted-foreground/20" },
  { status: "enviado_fornecedor", label: "Enviada Fornecedor", hint: "Aguardando análise", tone: "bg-blue-500/5 border-blue-500/30" },
  { status: "em_validacao_fiscal", label: "Validação Fiscal", hint: "Em análise técnica", tone: "bg-amber-500/5 border-amber-500/30" },
  { status: "em_rateio_analista", label: "Rateio Analista", hint: "Apropriação contábil", tone: "bg-purple-500/5 border-purple-500/30" },
  { status: "aprovacao_gestor", label: "Aprovação Gestor", hint: "Aguardando assinatura", tone: "bg-orange-500/5 border-orange-500/30" },
  { status: "aprovado", label: "Aprovada", hint: "Fechada para faturamento", tone: "bg-emerald-500/5 border-emerald-500/30" },
  { status: "rejeitado", label: "Rejeitada", hint: "Devolvida", tone: "bg-destructive/5 border-destructive/30" },
];

type Meas = {
  id: string;
  competencia: string;
  status: Status;
  valor_liquido: number | null;
  valor_bruto: number | null;
  periodo_inicio: string;
  updated_at: string;
  contract_id: string;
  contracts: { contratada: string; numero_contrato: string } | null;
};

const brl = (n: number) =>
  (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

function KanbanPage() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const canMove = isAnyRole(["admin", "gestor", "fiscal", "analista", "fornecedor"]);
  const canProvision = isAnyRole(["admin", "gestor"]);
  const [filter, setFilter] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTarget, setBulkTarget] = useState<Status | "">("");

  const runProvision = useServerFn(provisionMeasurements);
  const provision = useMutation({
    mutationFn: async () => await runProvision({ data: {} }),
    onSuccess: (r) => {
      toast.success(
        r.totalCriadas > 0
          ? `${r.totalCriadas} competência(s) aprovisionada(s) em ${r.contratos} contrato(s)`
          : "Nenhuma competência pendente para aprovisionar"
      );
      qc.invalidateQueries({ queryKey: ["meas-kanban"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });



  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelected(new Set());
    setBulkTarget("");
  };

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["meas-kanban"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurements")
        .select(
          "id, competencia, status, valor_liquido, valor_bruto, periodo_inicio, updated_at, contract_id, contracts(contratada, numero_contrato)"
        )
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Meas[];
    },
  });

  const move = useMutation({
    mutationFn: async ({ id, status, from }: { id: string; status: Status; from?: Status; motivo?: string | null }) => {
      let motivo: string | null = null;
      if (from && needsReason(from, status)) {
        motivo = askReason("Motivo para voltar ou rejeitar a medição (fica no histórico):");
        if (!motivo) throw new Error("Mudança cancelada: informe o motivo.");
      }
      await changeMeasurementStatus(id, status, motivo);
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["meas-kanban"] });
      const prev = qc.getQueryData<Meas[]>(["meas-kanban"]);
      qc.setQueryData<Meas[]>(["meas-kanban"], (old) =>
        (old ?? []).map((m) => (m.id === id ? { ...m, status } : m))
      );
      return { prev };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["meas-kanban"], ctx.prev);
      toast.error(e.message);
    },
    onSuccess: () => toast.success("Status atualizado"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["meas-kanban"] }),
  });

  const bulkMove = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: Status }) => {
      const current = new Map(rows.map((r) => [r.id, r.status]));
      const precisaMotivo = ids.some((i) => needsReason(current.get(i) ?? status, status));
      const motivo = precisaMotivo ? askReason("Motivo para voltar ou rejeitar as medições selecionadas:") : null;
      if (precisaMotivo && !motivo) throw new Error("Mudança cancelada: informe o motivo.");
      const falhas: string[] = [];
      let ok = 0;
      for (const i of ids) {
        try { await changeMeasurementStatus(i, status, motivo); ok++; }
        catch (e) { falhas.push((e as Error).message); }
      }
      if (falhas.length) {
        qc.invalidateQueries({ queryKey: ["meas-kanban"] });
        throw new Error(`${ok} atualizada(s), ${falhas.length} recusada(s): ${Array.from(new Set(falhas)).join(" · ")}`);
      }
      return ok;
    },
    onSuccess: (_d, vars) => {
      toast.success(`${vars.ids.length} medição(ões) atualizada(s)`);
      clearSelection();
      qc.invalidateQueries({ queryKey: ["meas-kanban"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.competencia.toLowerCase().includes(q) ||
        r.contracts?.contratada?.toLowerCase().includes(q) ||
        r.contracts?.numero_contrato?.toLowerCase().includes(q)
    );
  }, [rows, filter]);

  const grouped = useMemo(() => {
    const g = new Map<Status, Meas[]>();
    COLUMNS.forEach((c) => g.set(c.status, []));
    filtered.forEach((m) => g.get(m.status)?.push(m));
    return g;
  }, [filtered]);

  const totals = useMemo(() => {
    const t = new Map<Status, number>();
    COLUMNS.forEach((c) => t.set(c.status, 0));
    filtered.forEach((m) => t.set(m.status, (t.get(m.status) ?? 0) + Number(m.valor_liquido ?? 0)));
    return t;
  }, [filtered]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-10 p-6 md:p-10 animate-fade-up">
      <PageTabs tabs={MEDICOES_TABS} />
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5">
              <KanbanSquare className="h-6 w-6 text-primary" />
            </div>
            <h1 className="text-4xl md:text-5xl tracking-tight text-foreground">Fluxo de <span className="text-primary font-bold">Medições</span></h1>
          </div>
          <p className="max-w-2xl text-lg font-medium text-muted-foreground/80 text-balance">
            Gestão estratégica do ciclo de faturamento. {canMove ? "Arraste os cartões para atualizar o status em tempo real." : "Acompanhe o status e progresso de cada contrato."}
          </p>
        </div>
        <div className="relative w-full md:w-96 group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground transition-colors group-focus-within:text-primary" aria-hidden="true" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar por contrato ou competência..."
            aria-label="Filtrar medições por contrato ou competência"
            className="h-14 pl-12 pr-4 text-base rounded-2xl border-border/50 bg-card shadow-sm transition-all focus-visible:ring-4 focus-visible:ring-primary/10"
          />
        </div>
      </div>

      {canMove && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={selectMode ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setSelectMode((v) => !v);
              if (selectMode) clearSelection();
            }}
          >
            <CheckSquare className="mr-2 h-4 w-4" />
            {selectMode ? "Sair da seleção" : "Selecionar em lote"}
          </Button>
          {canProvision && (
            <Button
              variant="outline"
              size="sm"
              disabled={provision.isPending}
              onClick={() => provision.mutate()}
              title="Cria as competências mensais faltantes (16→15) desde o início de cada contrato, em rascunho"
            >
              <CalendarPlus className="mr-2 h-4 w-4" />
              {provision.isPending ? "Aprovisionando…" : "Gerar aprovisionamento"}
            </Button>
          )}
          {selectMode && (
            <span className="text-xs text-muted-foreground">
              Clique nos cartões para selecionar. Use o link de detalhe pelo título.
            </span>
          )}
        </div>
      )}


      {isLoading ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">Carregando…</Card>
      ) : (
        <div className="flex gap-6 overflow-x-auto pb-8 scrollbar-hide">
          {COLUMNS.map((col, idx) => {
            const items = grouped.get(col.status) ?? [];
            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  if (canMove && dragId) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!canMove || !dragId) return;
                  const m = rows.find((r) => r.id === dragId);
                  if (m && m.status !== col.status) move.mutate({ id: dragId, status: col.status, from: m.status });
                  setDragId(null);
                }}
                className={cn("flex min-w-[320px] max-w-[320px] flex-col gap-4 rounded-3xl border border-border/50 bg-muted/30 p-4 transition-all animate-fade-up", `stagger-${Math.min(idx+1, 4)}`)}
              >
                <div className="flex flex-col gap-2 px-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                      {col.label}
                    </span>
                    <Badge variant="secondary" className="rounded-full bg-background/50 px-2.5 py-0.5 text-[10px] font-bold shadow-sm">
                      {items.length}
                    </Badge>
                  </div>
                  <div className="text-[10px] font-medium text-muted-foreground/60 uppercase tracking-wider">
                    {col.hint}
                  </div>
                </div>
                
                <div className="mx-2 flex items-center justify-between rounded-xl bg-background/40 p-3 shadow-inner">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Total Líquido</span>
                  <span className="text-sm font-bold text-foreground">{brl(totals.get(col.status) ?? 0)}</span>
                </div>

                <div className="flex flex-col gap-2">
                  {items.map((m) => {
                    const isSel = selected.has(m.id);
                    const card = (
                      <div className="relative">
                        {selectMode && canMove && (
                          <div
                            className="absolute left-2 top-2 z-10"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleSelect(m.id);
                            }}
                          >
                            <Checkbox checked={isSel} className="bg-background shadow" />
                          </div>
                        )}
                        <KanbanCard
                          m={m}
                          canMove={canMove && !selectMode}
                          onDragStart={() => setDragId(m.id)}
                          onDragEnd={() => setDragId(null)}
                        />
                        {isSel && (
                          <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-primary" />
                        )}
                      </div>
                    );
                    return selectMode ? (
                      <div
                        key={m.id}
                        className="block cursor-pointer"
                        onClick={() => toggleSelect(m.id)}
                      >
                        {card}
                      </div>
                    ) : (
                      <Link
                        key={m.id}
                        to="/contratos/$id"
                        params={{ id: m.contract_id }}
                        className="block"
                      >
                        {card}
                      </Link>
                    );
                  })}
                  {items.length === 0 && (
                    <div className="rounded-md border border-dashed border-muted-foreground/20 p-3 text-center text-[11px] text-muted-foreground">
                      Vazio
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectMode && selected.size > 0 && (
        <div className="fixed bottom-4 left-1/2 z-30 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border bg-background/95 p-3 shadow-2xl backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="text-xs">
              {selected.size} selecionada(s)
            </Badge>
            <Select value={bulkTarget} onValueChange={(v) => setBulkTarget(v as Status)}>
              <SelectTrigger className="h-9 w-[220px]">
                <SelectValue placeholder="Mover para…" />
              </SelectTrigger>
              <SelectContent>
                {COLUMNS.map((c) => (
                  <SelectItem key={c.status} value={c.status}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              disabled={!bulkTarget || bulkMove.isPending}
              onClick={() =>
                bulkMove.mutate({ ids: Array.from(selected), status: bulkTarget as Status })
              }
            >
              Aplicar
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              <X className="mr-1 h-4 w-4" /> Limpar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}


function KanbanCard({
  m,
  canMove,
  onDragStart,
  onDragEnd,
}: {
  m: Meas;
  canMove: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  // Aprovisionada e ainda sem informações/fechamento → destaque em vermelho
  const pendente = m.status !== "aprovado" && Number(m.valor_bruto ?? 0) === 0;
  return (
    <Card
      draggable={canMove}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative overflow-hidden border-none bg-card p-5 shadow-sm transition-all duration-300 hover:shadow-xl hover:translate-y-[-2px] active:scale-[0.98]",
        pendente && "bg-destructive/5 ring-1 ring-destructive/40",
        canMove ? "cursor-grab active:cursor-grabbing" : ""
      )}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className={cn("font-display text-lg font-bold uppercase tracking-tight", pendente ? "text-destructive" : "text-primary")}>
                {m.competencia}
              </span>
              {canMove && (
                <GripVertical className="h-4 w-4 text-muted-foreground/20 group-hover:text-primary transition-colors" />
              )}
            </div>
            {pendente && (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-destructive">
                <AlertTriangle className="h-3 w-3" /> Pendente de informações
              </span>
            )}
            <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground/60">
              <Calendar className="h-3 w-3" />
              <span>Atualizado em {new Date(m.updated_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
            </div>
          </div>
        </div>


        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground/80">
            <Building2 className="h-3.5 w-3.5 text-primary/60" />
            <span className="truncate">{m.contracts?.contratada ?? "—"}</span>
          </div>
          <div className="text-[10px] font-medium text-muted-foreground/60 uppercase tracking-widest pl-5">
            CT {m.contracts?.numero_contrato ?? "—"}
          </div>
        </div>

        <div className="flex items-end justify-between border-t border-border/50 pt-4">
          <div className="flex flex-col">
            <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/50">Líquido</span>
            <span className="text-lg font-bold text-foreground leading-none">{brl(Number(m.valor_liquido ?? 0))}</span>
          </div>
          <div className="h-8 w-8 rounded-full bg-primary/5 flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-all">
            <ArrowLeft className="h-4 w-4 rotate-180" />
          </div>
        </div>
      </div>
      <div className="absolute top-0 left-0 w-1 h-full bg-primary/20 group-hover:bg-primary transition-colors" />
    </Card>
  );
}
