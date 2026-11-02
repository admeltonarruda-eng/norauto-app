import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Activity, Brain, AlertTriangle, CheckCircle2, XCircle, Clock, Sparkles, ThumbsUp, ThumbsDown, MessageSquare, RefreshCw } from "lucide-react";
import {
  detectAnomaly,
  resolveAnomaly,
  submitFeedback,
  registerFeedbackLoop,
} from "@/lib/intelligence.functions";

export const Route = createFileRoute("/_app/inteligencia")({
  head: () => ({ meta: [
    { title: "Inteligência Operacional | Gestão Norauto" },
    { name: "description", content: "Anomalias e acompanhamento dos processos de medições." },
    { property: "og:title", content: "Inteligência Operacional | Gestão Norauto" },
    { property: "og:description", content: "Anomalias e acompanhamento dos processos de medições." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    const { data: rolesData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id);
    const isAdmin = (rolesData ?? []).some((r) => r.role === "admin");
    if (!isAdmin) throw redirect({ to: "/dashboard" });
  },
  component: Page,
});

type ProcessLog = {
  id: string;
  process_name: string;
  step_name: string;
  status: "success" | "failure" | "running" | "warning";
  duration_ms: number | null;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type Anomaly = {
  id: string;
  process_name: string;
  severity: "low" | "medium" | "high" | "critical";
  description: string;
  suggested_action: string | null;
  root_cause: string | null;
  resolved: boolean;
  created_at: string;
};

const SEV_COLORS: Record<Anomaly["severity"], string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-accent/20 text-accent-foreground border-accent/40",
  high: "bg-orange-500/15 text-orange-700 border-orange-500/40 dark:text-orange-300",
  critical: "bg-destructive/15 text-destructive border-destructive/40",
};

const STATUS_BADGE: Record<ProcessLog["status"], { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  success: { label: "Sucesso", cls: "bg-success/10 text-success border-success/30", Icon: CheckCircle2 },
  failure: { label: "Falha", cls: "bg-destructive/10 text-destructive border-destructive/30", Icon: XCircle },
  running: { label: "Em curso", cls: "bg-primary/10 text-primary border-primary/30", Icon: Clock },
  warning: { label: "Atenção", cls: "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300", Icon: AlertTriangle },
};

function Page() {
  const qc = useQueryClient();
  const detectFn = useServerFn(detectAnomaly);
  const resolveFn = useServerFn(resolveAnomaly);
  const feedbackFn = useServerFn(submitFeedback);
  const loopFn = useServerFn(registerFeedbackLoop);
  const [analyzing, setAnalyzing] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<ProcessLog | null>(null);
  const [feedbackComment, setFeedbackComment] = useState("");

  const { data: logs = [] } = useQuery<ProcessLog[]>({
    queryKey: ["process_logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("process_logs")
        .select("id,process_name,step_name,status,duration_ms,error_message,metadata,created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as ProcessLog[];
    },
    refetchOnWindowFocus: true,
  });

  const { data: anomalies = [] } = useQuery<Anomaly[]>({
    queryKey: ["anomalies"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("anomalies")
        .select("id,process_name,severity,description,suggested_action,root_cause,resolved,created_at")
        .order("resolved", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Anomaly[];
    },
  });

  // Realtime
  useEffect(() => {
    const ch = supabase
      .channel("intelligence")
      .on("postgres_changes", { event: "*", schema: "public", table: "process_logs" }, () => {
        qc.invalidateQueries({ queryKey: ["process_logs"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "anomalies" }, () => {
        qc.invalidateQueries({ queryKey: ["anomalies"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);

  const metrics = useMemo(() => {
    const last100 = logs.slice(0, 100);
    const total = last100.length || 1;
    const ok = last100.filter((l) => l.status === "success").length;
    const fail = last100.filter((l) => l.status === "failure").length;
    const avgDur =
      last100.filter((l) => l.duration_ms != null).reduce((s, l) => s + (l.duration_ms ?? 0), 0) /
        (last100.filter((l) => l.duration_ms != null).length || 1) || 0;
    const openAnomalies = anomalies.filter((a) => !a.resolved).length;
    return {
      fluidez: Math.round((ok / total) * 100),
      falhas: fail,
      avgDur: Math.round(avgDur),
      abertas: openAnomalies,
    };
  }, [logs, anomalies]);

  const runAnalysis = async () => {
    setAnalyzing(true);
    try {
      const res = await detectFn({ data: { windowHours: 24 } });
      toast.success(res.message ?? `${res.anomaliesCreated} anomalia(s) detectada(s)`);
      qc.invalidateQueries({ queryKey: ["anomalies"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha na análise");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleQuickFeedback = async (log: ProcessLog, rating: "correct" | "incorrect") => {
    try {
      const fb = await feedbackFn({ data: { processLogId: log.id, rating } });
      if (rating === "incorrect") {
        await loopFn({
          data: {
            errorPattern: `${log.process_name} → ${log.step_name}: ${log.error_message ?? "comportamento incorreto"}`,
            correction: "Marcado como incorreto pelo usuário — requer investigação",
            processName: log.process_name,
            feedbackId: fb.id,
            context: { logId: log.id, metadata: log.metadata },
          },
        });
      }
      toast.success("Feedback registrado");
      qc.invalidateQueries({ queryKey: ["process_logs"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha ao registrar feedback");
    }
  };

  const submitCorrection = async () => {
    if (!feedbackTarget || !feedbackComment.trim()) return;
    try {
      const fb = await feedbackFn({
        data: {
          processLogId: feedbackTarget.id,
          rating: "partial",
          comment: feedbackComment.trim(),
        },
      });
      await loopFn({
        data: {
          errorPattern: `${feedbackTarget.process_name} → ${feedbackTarget.step_name}: ${feedbackTarget.error_message ?? "—"}`,
          correction: feedbackComment.trim(),
          processName: feedbackTarget.process_name,
          feedbackId: fb.id,
          context: { logId: feedbackTarget.id },
        },
      });
      toast.success("Correção adicionada à base de conhecimento");
      setFeedbackTarget(null);
      setFeedbackComment("");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  };

  const resolve = async (id: string) => {
    try {
      await resolveFn({ data: { anomalyId: id } });
      toast.success("Anomalia marcada como resolvida");
      qc.invalidateQueries({ queryKey: ["anomalies"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha");
    }
  };

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:flex-wrap sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-2xl font-semibold sm:text-3xl">
            <Brain className="h-6 w-6 shrink-0 text-primary sm:h-7 sm:w-7" />
            <span className="truncate">Inteligência Operacional</span>
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Monitoramento em tempo real, anomalias detectadas pela IA e base de aprendizado.
          </p>
        </div>
        <Button onClick={runAnalysis} disabled={analyzing} className="shrink-0">
          {analyzing ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          <span className="hidden sm:inline">{analyzing ? "Analisando…" : "Rodar análise IA"}</span>
          <span className="sm:hidden">{analyzing ? "…" : "IA"}</span>
        </Button>
      </header>

      {/* Métricas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Metric label="Fluidez (sucesso/100)" value={`${metrics.fluidez}%`} accent={metrics.fluidez >= 90} icon={Activity} />
        <Metric label="Falhas recentes" value={String(metrics.falhas)} icon={XCircle} />
        <Metric label="Duração média" value={`${metrics.avgDur} ms`} icon={Clock} />
        <Metric label="Anomalias abertas" value={String(metrics.abertas)} icon={AlertTriangle} accent={metrics.abertas === 0} />
      </div>

      {/* Anomalias */}
      <Card className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Anomalias detectadas pela IA</h2>
          <Badge variant="outline">{anomalies.filter((a) => !a.resolved).length} abertas</Badge>
        </div>
        {anomalies.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma anomalia registrada ainda. Rode a análise para começar.</p>
        ) : (
          <div className="space-y-3">
            {anomalies.map((a) => (
              <div key={a.id} className={`rounded-lg border p-4 ${a.resolved ? "opacity-60" : ""}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge className={`uppercase ${SEV_COLORS[a.severity]}`}>{a.severity}</Badge>
                  <span className="font-medium">{a.process_name}</span>
                  {a.resolved && <Badge variant="outline" className="text-success">Resolvida</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground">{new Date(a.created_at).toLocaleString("pt-BR")}</span>
                </div>
                <p className="mb-2 text-sm">{a.description}</p>
                {a.root_cause && (
                  <p className="text-xs text-muted-foreground"><b>Causa raiz:</b> {a.root_cause}</p>
                )}
                {a.suggested_action && (
                  <div className="mt-2 rounded-md border border-accent/30 bg-accent/5 p-2 text-xs">
                    <b className="text-accent-foreground">Ação sugerida:</b> {a.suggested_action}
                  </div>
                )}
                {!a.resolved && (
                  <div className="mt-3 flex justify-end">
                    <Button size="sm" variant="outline" onClick={() => resolve(a.id)}>
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Marcar como resolvida
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Stream de logs */}
      <Card className="p-6">
        <h2 className="mb-4 font-display text-lg font-semibold">Stream de processos (tempo real)</h2>
        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum log ainda. Os processos do sistema aparecerão aqui assim que forem instrumentados.</p>
        ) : (
          <div className="max-h-[500px] overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Quando</th>
                  <th className="px-3 py-2 text-left">Processo</th>
                  <th className="px-3 py-2 text-left">Etapa</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Duração</th>
                  <th className="px-3 py-2 text-right">Feedback</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => {
                  const S = STATUS_BADGE[l.status];
                  return (
                    <tr key={l.id} className="border-b hover:bg-muted/20">
                      <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString("pt-BR")}</td>
                      <td className="px-3 py-2 text-xs font-medium">{l.process_name}</td>
                      <td className="px-3 py-2 text-xs">
                        {l.step_name}
                        {l.error_message && <div className="text-[10px] text-destructive">{l.error_message}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className={`gap-1 text-xs ${S.cls}`}>
                          <S.Icon className="h-3 w-3" />
                          {S.label}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs">{l.duration_ms != null ? `${l.duration_ms} ms` : "—"}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Marcar como correto" onClick={() => handleQuickFeedback(l, "correct")}>
                            <ThumbsUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Marcar como erro" onClick={() => handleQuickFeedback(l, "incorrect")}>
                            <ThumbsDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Corrigir comportamento" onClick={() => setFeedbackTarget(l)}>
                            <MessageSquare className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={!!feedbackTarget} onOpenChange={(o) => !o && setFeedbackTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corrigir comportamento</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {feedbackTarget?.process_name} → {feedbackTarget?.step_name}
          </p>
          <Textarea
            placeholder="Descreva o que o sistema deveria ter feito (essa correção alimenta a IA)…"
            rows={5}
            value={feedbackComment}
            onChange={(e) => setFeedbackComment(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setFeedbackTarget(null)}>Cancelar</Button>
            <Button onClick={submitCorrection} disabled={!feedbackComment.trim()}>Salvar correção</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ label, value, icon: Icon, accent }: { label: string; value: string; icon: typeof Activity; accent?: boolean }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className={`mt-2 font-display text-2xl font-semibold ${accent ? "text-success" : ""}`}>{value}</div>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-secondary text-primary">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}
