import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { brlValor } from "@/lib/format";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { CabecalhoModulo } from "@/components/dados";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, RefreshCw, Sparkles, CheckCircle2, AlertTriangle, Pencil, Lock, Unlock } from "lucide-react";
import { toast } from "sonner";
import {
  recomputeBudgetActuals, addManualActual, closeBudgetPeriod,
  generateNextYearBudget, approveProjection,
} from "@/lib/budget.functions";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";

export const Route = createFileRoute("/_app/orcamento/$id")({
head: () => ({ meta: [{ title: "Orçamento · Norauto" }, { name: "description", content: "Detalhe do orçamento, itens e aprovação." }, { property: "og:title", content: "Orçamento · Norauto" }, { property: "og:description", content: "Detalhe do orçamento, itens e aprovação." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),   beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
  },
  component: Page,
  errorComponent: ({ error, reset }) => (
    <RouteError error={error} reset={reset} title="Não foi possível abrir este orçamento" />
  ),
  notFoundComponent: () => (
    <RouteNotFound title="Orçamento não encontrado" backTo="/orcamento" backLabel="Voltar aos orçamentos" />
  ),
});

const MONTHS = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

function fmtBRL(n: number | null | undefined) {
  return brlValor(n);
}

function semaforoBg(pct: number | null): string {
  if (pct == null) return "";
  const abs = Math.abs(pct);
  if (abs <= 5) return "bg-success/10 text-success";
  if (abs <= 15) return "bg-attention/15 text-attention";
  return "bg-destructive/15 text-destructive";
}

function Page() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const canEdit = isAnyRole(["admin", "gestor", "analista"]);
  const canClose = isAnyRole(["admin", "gestor"]);

  const recomputeFn = useServerFn(recomputeBudgetActuals);
  const manualFn = useServerFn(addManualActual);
  const closeFn = useServerFn(closeBudgetPeriod);
  const generateFn = useServerFn(generateNextYearBudget);
  const approveFn = useServerFn(approveProjection);

  const [aiOpen, setAiOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState<{ month: number } | null>(null);

  const { data: budget } = useQuery({
    queryKey: ["budget", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budgets")
        .select("*, contracts(numero_contrato, contratada, cod_sap)")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const { data: lines = [] } = useQuery({
    queryKey: ["budget-lines", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budget_lines")
        .select("*")
        .eq("budget_id", id)
        .order("row_index", { ascending: true })
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: vva = [] } = useQuery({
    queryKey: ["budget-vva", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_budget_vs_actual")
        .select("*")
        .eq("budget_id", id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: closures = [] } = useQuery({
    queryKey: ["budget-closures", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budget_period_closures")
        .select("*")
        .eq("budget_id", id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: projections = [] } = useQuery({
    queryKey: ["budget-projections", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budget_projections")
        .select("*")
        .eq("source_budget_id", id)
        .order("generated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  // KPIs
  const kpis = useMemo(() => {
    const orc = vva.reduce((s, r) => s + Number(r.orcado ?? 0), 0);
    const real = vva.reduce((s, r) => s + Number(r.realizado ?? 0), 0);
    const desvio = real - orc;
    const aderencia = orc > 0 ? (real / orc) * 100 : null;
    return { orc, real, desvio, aderencia };
  }, [vva]);

  // matriz mês × cc × classe agregada por mês (resumo) e por cc/classe
  const byMonth = useMemo(() => {
    const m: Record<number, { orcado: number; realizado: number }> = {};
    for (let i = 1; i <= 12; i++) m[i] = { orcado: 0, realizado: 0 };
    for (const r of vva) {
      const mo = Number(r.month);
      if (!m[mo]) m[mo] = { orcado: 0, realizado: 0 };
      m[mo].orcado += Number(r.orcado ?? 0);
      m[mo].realizado += Number(r.realizado ?? 0);
    }
    return m;
  }, [vva]);

  const pivot = useMemo(() => {
    type Cell = { cc: string; classe: string; meses: number[]; total: number; realizado: number };
    const map = new Map<string, Cell>();
    for (const r of vva) {
      const key = `${r.cost_center_code ?? "—"}|${r.classe_custo_codigo ?? "—"}`;
      const cur = map.get(key) ?? {
        cc: r.cost_center_code ?? "—",
        classe: r.classe_custo_codigo ?? "—",
        meses: Array(12).fill(0),
        total: 0,
        realizado: 0,
      };
      const mi = Number(r.month) - 1;
      if (mi >= 0 && mi < 12) cur.meses[mi] += Number(r.orcado ?? 0);
      cur.total += Number(r.orcado ?? 0);
      cur.realizado += Number(r.realizado ?? 0);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [vva]);

  async function handleRecompute() {
    try {
      const r = await recomputeFn({ data: { budgetId: id } });
      toast.success(`Realizado atualizado (${r.inserted} agregados).`);
      qc.invalidateQueries({ queryKey: ["budget-vva", id] });
    } catch (e: any) {
      toast.error(e?.message ?? "Falha");
    }
  }

  const pagPivot = usePaginacao(pivot);
  const pagLines = usePaginacao(lines);
  if (!budget) return <Carregando cartao />;

  return (
    <div className="space-y-4 p-4 sm:p-6 lg:p-8">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <Link to="/orcamento" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3 w-3" /> Voltar para orçamentos
          </Link>
          <div className="mt-2"><CabecalhoModulo titulo={budget.name} descricao={<>{budget.contracts?.numero_contrato} · {budget.contracts?.contratada} · Ano {budget.year}</>} /></div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" onClick={handleRecompute}>
            <RefreshCw className="mr-1 h-4 w-4" /> <span className="hidden sm:inline">Recalcular realizado</span><span className="sm:hidden">Recalc</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Orçado anual</div>
          <div className="text-2xl font-bold mt-1">{fmtBRL(kpis.orc)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Realizado YTD</div>
          <div className="text-2xl font-bold mt-1">{fmtBRL(kpis.real)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Desvio</div>
          <div className={`text-2xl font-bold mt-1 ${kpis.desvio > 0 ? "text-destructive" : "text-success"}`}>
            {fmtBRL(kpis.desvio)}
          </div>
        </Card>
        <Card className="p-4 bg-sidebar text-sidebar-foreground">
          <div className="text-xs uppercase tracking-wider opacity-80">Aderência</div>
          <div className="text-2xl font-bold mt-1">
            {kpis.aderencia == null ? "—" : `${kpis.aderencia.toFixed(1)}%`}
          </div>
        </Card>
      </div>

      <Tabs defaultValue="visao" className="space-y-4">
        <TabsList>
          <TabsTrigger value="visao">Visão geral</TabsTrigger>
          <TabsTrigger value="matriz">Mês × CC × Classe</TabsTrigger>
          <TabsTrigger value="linhas">Linhas ({lines.length})</TabsTrigger>
          <TabsTrigger value="ia">Projeção IA</TabsTrigger>
        </TabsList>

        <TabsContent value="visao" className="space-y-4">
          <Card className="p-4">
            <h3 className="font-semibold mb-3">Acompanhamento mensal</h3>
            {/* Mobile: scroll horizontal com snap (cards 60% da viewport, mostra "espia" do próximo).
                Desktop ≥md: grid de 6 colunas como antes. Mantém legibilidade sem comprimir números. */}
            <div className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 [-webkit-overflow-scrolling:touch] md:mx-0 md:grid md:grid-cols-6 md:gap-2 md:overflow-visible md:px-0">
              {MONTHS.map((label, i) => {
                const mo = i + 1;
                const cell = byMonth[mo] ?? { orcado: 0, realizado: 0 };
                const desv = cell.realizado - cell.orcado;
                const pct = cell.orcado > 0 ? (desv / cell.orcado) * 100 : null;
                const closure = closures.find((c) => c.month === mo);
                return (
                  <Card key={mo} className={`w-[60vw] shrink-0 snap-start p-3 md:w-auto md:shrink ${semaforoBg(pct)}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{label}</span>
                      {closure?.status === "fechado" ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        canClose && (
                          <button
                            onClick={() => setCloseOpen({ month: mo })}
                            className="text-xs hover:underline flex items-center gap-1"
                            aria-label={`Fechar mês ${label}`}
                          >
                            <Unlock className="h-3 w-3" />
                          </button>
                        )
                      )}
                    </div>
                    <div className="text-3xs uppercase opacity-70 mt-1">Orç</div>
                    <div className="text-sm font-mono">{fmtBRL(cell.orcado)}</div>
                    <div className="text-3xs uppercase opacity-70 mt-1">Real</div>
                    <div className="text-sm font-mono">{fmtBRL(cell.realizado)}</div>
                    <div className="text-3xs mt-1">{pct == null ? "—" : `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`}</div>
                  </Card>
                );
              })}
            </div>

          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold">Etapas de fechamento</h3>
              {canEdit && (
                <Button size="sm" variant="outline" onClick={() => setManualOpen(true)}>
                  <Pencil className="h-3.5 w-3.5 mr-1" /> Lançar realizado manual
                </Button>
              )}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mês</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aderência</TableHead>
                  <TableHead className="text-right">Desvio</TableHead>
                  <TableHead>Comentário</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {closures.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground text-sm">
                    Nenhum mês fechado ainda.
                  </TableCell></TableRow>
                ) : closures.sort((a,b)=>a.month-b.month).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{MONTHS[c.month - 1]}</TableCell>
                    <TableCell>
                      <Badge variant={c.status === "fechado" ? "default" : "outline"}>
                        {c.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{c.aderencia_pct == null ? "—" : `${c.aderencia_pct}%`}</TableCell>
                    <TableCell className="text-right">{fmtBRL(Number(c.desvio_total ?? 0))}</TableCell>
                    <TableCell className="text-xs">{c.comentario ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="matriz">
          <Card className="p-3 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 bg-background">CC</TableHead>
                  <TableHead>Classe</TableHead>
                  {MONTHS.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}
                  <TableHead className="text-right">Orçado FY</TableHead>
                  <TableHead className="text-right">Realizado</TableHead>
                  <TableHead className="text-right">Δ %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagPivot.itens.map((p, i) => {
                  const pct = p.total > 0 ? ((p.realizado - p.total) / p.total) * 100 : null;
                  return (
                    <TableRow key={i}>
                      <TableCell className="sticky left-0 bg-background font-mono text-xs">{p.cc}</TableCell>
                      <TableCell className="font-mono text-xs">{p.classe}</TableCell>
                      {p.meses.map((v, j) => (
                        <TableCell key={j} className="text-right text-xs font-mono">{v ? fmtBRL(v) : "—"}</TableCell>
                      ))}
                      <TableCell className="text-right text-xs font-mono font-semibold">{fmtBRL(p.total)}</TableCell>
                      <TableCell className="text-right text-xs font-mono">{fmtBRL(p.realizado)}</TableCell>
                      <TableCell className={`text-right text-xs ${semaforoBg(pct)}`}>
                        {pct == null ? "—" : `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Paginacao {...pagPivot} />
          </Card>
        </TabsContent>

        <TabsContent value="linhas">
          <Card className="p-3 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>CC</TableHead>
                  <TableHead>Classe</TableHead>
                  <TableHead>Linha</TableHead>
                  <TableHead>Equipamento</TableHead>
                  <TableHead className="text-right">Vu BRL</TableHead>
                  <TableHead className="text-right">Qtd FY</TableHead>
                  <TableHead className="text-right">Valor FY</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagLines.itens.map((l: any) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs">{l.row_index}</TableCell>
                    <TableCell className="font-mono text-xs">{l.cost_center_code}</TableCell>
                    <TableCell className="font-mono text-xs">{l.classe_custo_codigo}</TableCell>
                    <TableCell className="text-xs">{l.descricao_linha?.slice(0, 40)}</TableCell>
                    <TableCell className="text-xs">{l.descricao_equipamento ?? l.equipamento ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{fmtBRL(Number(l.valor_unitario_brl ?? 0))}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{Number(l.qtd_fy ?? 0)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{fmtBRL(Number(l.valor_fy ?? 0))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Paginacao {...pagLines} />
          </Card>
        </TabsContent>

        <TabsContent value="ia" className="space-y-3">
          <div className="flex justify-end">
            {canEdit && (
              <Button onClick={() => setAiOpen(true)}>
                <Sparkles className="h-4 w-4 mr-1" /> Gerar BP {budget.year + 1}
              </Button>
            )}
          </div>
          {projections.length === 0 ? (
            <Card className="p-10 text-center">
              <Sparkles className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <h3 className="font-semibold">Nenhuma projeção ainda</h3>
              <p className="text-sm text-muted-foreground mt-1">
                A IA usa o BP atual + realizado para propor o orçamento do próximo ano.
              </p>
            </Card>
          ) : (
            <div className="grid gap-3">
              {projections.map((p: any) => (
                <Card key={p.id} className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold">Projeção BP {p.target_year}</h4>
                      <p className="text-xs text-muted-foreground">
                        {new Date(p.generated_at).toLocaleString("pt-BR")} · {p.ai_model}
                      </p>
                    </div>
                    <Badge variant={p.status === "approved" ? "default" : "outline"}>{p.status}</Badge>
                  </div>
                  <p className="text-sm mt-3">{p.ai_rationale?.rationale ?? "—"}</p>
                  <div className="text-xs text-muted-foreground mt-2">
                    {(p.lines as any[])?.length ?? 0} linhas geradas
                  </div>
                  {p.status === "draft" && canEdit && (
                    <Button
                      size="sm"
                      className="mt-3"
                      onClick={async () => {
                        try {
                          const r = await approveFn({
                            data: { projectionId: p.id, name: `BP${p.target_year} — gerado por IA` },
                          });
                          toast.success("Projeção aprovada e BP criado.");
                          qc.invalidateQueries({ queryKey: ["budgets"] });
                          qc.invalidateQueries({ queryKey: ["budget-projections", id] });
                        } catch (e: any) { toast.error(e?.message); }
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1" /> Aprovar e criar BP {p.target_year}
                    </Button>
                  )}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <GenerateAiDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        sourceYear={budget.year}
        onGenerate={async (params) => {
          try {
            await generateFn({ data: { sourceBudgetId: id, ...params } });
            toast.success("Projeção gerada — confira na aba IA.");
            qc.invalidateQueries({ queryKey: ["budget-projections", id] });
            setAiOpen(false);
          } catch (e: any) { toast.error(e?.message); }
        }}
      />

      <ManualActualDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        onSave={async (payload) => {
          try {
            await manualFn({ data: { budgetId: id, ...payload } });
            toast.success("Lançamento salvo.");
            qc.invalidateQueries({ queryKey: ["budget-vva", id] });
            setManualOpen(false);
          } catch (e: any) { toast.error(e?.message); }
        }}
      />

      {closeOpen && (
        <CloseMonthDialog
          open={!!closeOpen}
          onOpenChange={(v) => !v && setCloseOpen(null)}
          month={closeOpen.month}
          year={budget.year}
          onSave={async ({ status, comentario }) => {
            try {
              await closeFn({ data: { budgetId: id, year: budget.year, month: closeOpen.month, status, comentario } });
              toast.success("Mês atualizado.");
              qc.invalidateQueries({ queryKey: ["budget-closures", id] });
              setCloseOpen(null);
            } catch (e: any) { toast.error(e?.message); }
          }}
        />
      )}
    </div>
  );
}

function GenerateAiDialog({
  open, onOpenChange, sourceYear, onGenerate,
}: { open: boolean; onOpenChange: (v: boolean) => void; sourceYear: number; onGenerate: (p: { targetYear: number; inflacaoPct: number; crescimentoPct: number; observacoes?: string }) => Promise<void> }) {
  const [targetYear, setTargetYear] = useState(sourceYear + 1);
  const [inflacao, setInflacao] = useState(4.5);
  const [crescimento, setCrescimento] = useState(0);
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" /> Gerar projeção BP {targetYear}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label>Ano alvo</Label>
              <Input type="number" value={targetYear} onChange={(e) => setTargetYear(Number(e.target.value))} />
            </div>
            <div>
              <Label>Inflação (%)</Label>
              <Input type="number" step="0.1" value={inflacao} onChange={(e) => setInflacao(Number(e.target.value))} />
            </div>
            <div>
              <Label>Crescimento (%)</Label>
              <Input type="number" step="0.1" value={crescimento} onChange={(e) => setCrescimento(Number(e.target.value))} />
            </div>
          </div>
          <div>
            <Label>Observações para a IA</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={4}
              placeholder="Ex.: incluir 2 veículos novos no CC P3520009; congelar 626140; etc." />
          </div>
          <div className="text-xs text-muted-foreground bg-muted/50 p-2 rounded flex gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            A IA usa o BP atual + realizado agregados por CC × classe para propor o próximo ano.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
          <Button disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await onGenerate({ targetYear, inflacaoPct: inflacao, crescimentoPct: crescimento, observacoes: obs });
            } finally { setBusy(false); }
          }}>
            <Sparkles className="h-4 w-4 mr-1" /> Gerar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ManualActualDialog({
  open, onOpenChange, onSave,
}: { open: boolean; onOpenChange: (v: boolean) => void; onSave: (p: { costCenterCode?: string; classeCustoCodigo?: string; month: number; valor: number; origem: "manual" | "ajuste"; notes?: string }) => Promise<void> }) {
  const [cc, setCc] = useState("");
  const [classe, setClasse] = useState("");
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [valor, setValor] = useState(0);
  const [origem, setOrigem] = useState<"manual" | "ajuste">("manual");
  const [notes, setNotes] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lançar realizado manual</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Centro de Custo</Label><Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="P1100006" /></div>
          <div><Label>Classe</Label><Input value={classe} onChange={(e) => setClasse(e.target.value)} placeholder="626140" /></div>
          <div>
            <Label>Mês</Label>
            <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => <SelectItem key={i} value={String(i + 1)}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Valor (R$)</Label><Input type="number" step="0.01" value={valor} onChange={(e) => setValor(Number(e.target.value))} /></div>
          <div className="col-span-2">
            <Label>Tipo</Label>
            <Select value={origem} onValueChange={(v: any) => setOrigem(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Manual (complemento)</SelectItem>
                <SelectItem value="ajuste">Ajuste (corrigir realizado)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2"><Label>Observação</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => onSave({
            costCenterCode: cc || undefined,
            classeCustoCodigo: classe || undefined,
            month, valor, origem, notes: notes || undefined,
          })}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CloseMonthDialog({
  open, onOpenChange, month, year, onSave,
}: { open: boolean; onOpenChange: (v: boolean) => void; month: number; year: number; onSave: (p: { status: "aberto" | "revisao" | "fechado"; comentario?: string }) => Promise<void> }) {
  const [status, setStatus] = useState<"aberto" | "revisao" | "fechado">("fechado");
  const [comentario, setComentario] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Fechar {MONTHS[month - 1]}/{year}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Status</Label>
            <Select value={status} onValueChange={(v: any) => setStatus(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="aberto">Aberto</SelectItem>
                <SelectItem value="revisao">Em revisão</SelectItem>
                <SelectItem value="fechado">Fechado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Comentário</Label>
            <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => onSave({ status, comentario: comentario || undefined })}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
