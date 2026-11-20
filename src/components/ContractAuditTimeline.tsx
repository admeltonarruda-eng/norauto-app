import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CheckCircle2,
  Send,
  ShieldCheck,
  FileText,
  AlertTriangle,
  Award,
  Activity,
  Clock,
  XCircle,
  Filter,
  Download,
} from "lucide-react";
// jsPDF/autotable (~430kb) carregados sob demanda ao clicar em "Exportar PDF"
async function loadPdf() {
  const [j, a] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF: j.default, autoTable: a.default };
}
import { toast } from "sonner";

type EventKind =
  | "med_created"
  | "med_sent"
  | "med_fiscal"
  | "med_analista"
  | "med_aprovado"
  | "sla"
  | "anomalia"
  | "log_falha";

type TimelineEvent = {
  id: string;
  at: Date;
  kind: EventKind;
  title: string;
  description?: string;
  actor?: string | null;
  badge?: { label: string; tone: "default" | "success" | "warning" | "danger" };
  href?: string;
};

const fmtBRL = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDt = (d: Date) =>
  d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

const KIND_META: Record<
  EventKind,
  { icon: any; ring: string; iconCls: string; label: string }
> = {
  med_created: { icon: FileText, ring: "ring-muted-foreground/30", iconCls: "text-muted-foreground", label: "Medição criada" },
  med_sent:    { icon: Send, ring: "ring-primary/40", iconCls: "text-primary", label: "Enviada" },
  med_fiscal:  { icon: CheckCircle2, ring: "ring-accent/40", iconCls: "text-accent", label: "Validação fiscal" },
  med_analista:{ icon: ShieldCheck, ring: "ring-accent/40", iconCls: "text-accent", label: "Ratificação analista" },
  med_aprovado:{ icon: Award, ring: "ring-success/40", iconCls: "text-success", label: "Aprovação gestor" },
  sla:         { icon: Activity, ring: "ring-gold/40", iconCls: "text-gold", label: "Avaliação SLA" },
  anomalia:    { icon: AlertTriangle, ring: "ring-destructive/40", iconCls: "text-destructive", label: "Anomalia" },
  log_falha:   { icon: XCircle, ring: "ring-destructive/40", iconCls: "text-destructive", label: "Falha de processo" },
};

const FILTERS: { id: "all" | EventKind; label: string }[] = [
  { id: "all", label: "Tudo" },
  { id: "med_aprovado", label: "Aprovações" },
  { id: "med_sent", label: "Envios" },
  { id: "med_fiscal", label: "Fiscal/Analista" },
  { id: "sla", label: "SLA" },
  { id: "anomalia", label: "Anomalias" },
  { id: "log_falha", label: "Falhas" },
];

export function ContractAuditTimeline({ contractId, contractLabel }: { contractId: string; contractLabel?: string }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  const { data, isLoading } = useQuery({
    queryKey: ["contract-timeline", contractId],
    queryFn: async () => {
      const meas = await supabase
        .from("measurements")
        .select(
          "id, competencia, status, valor_liquido, valor_bruto, created_at, enviado_em, validado_fiscal_em, ratificado_analista_em, aprovado_gestor_em",
        )
        .eq("contract_id", contractId);
      const measRows = meas.data ?? [];
      const ids = measRows.map((m) => m.id);

      const [sla, logs, anom] = await Promise.all([
        ids.length
          ? supabase
              .from("sla_evaluations")
              .select("id, measurement_id, score_total, classificacao, percentual_glosa, created_at")
              .in("measurement_id", ids)
          : Promise.resolve({ data: [] as any[] }),
        supabase
          .from("process_logs")
          .select("id, process_name, step_name, status, error_message, created_at, measurement_id")
          .eq("contract_id", contractId)
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("anomalies")
          .select("id, process_name, severity, description, suggested_action, resolved, created_at, related_logs")
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

      // Filtra anomalias relacionadas a logs deste contrato
      const logIds = new Set((logs.data ?? []).map((l: any) => l.id));
      const contractAnom = (anom.data ?? []).filter((a: any) =>
        Array.isArray(a.related_logs) && a.related_logs.some((rl: string) => logIds.has(rl)),
      );

      return { meas: measRows, sla: sla.data ?? [], logs: logs.data ?? [], anomalies: contractAnom };
    },
  });

  const events = useMemo<TimelineEvent[]>(() => {
    if (!data) return [];
    const out: TimelineEvent[] = [];
    const measMap = new Map(data.meas.map((m: any) => [m.id, m]));

    data.meas.forEach((m: any) => {
      const compLabel = m.competencia ?? "—";
      if (m.created_at)
        out.push({
          id: `m-create-${m.id}`,
          at: new Date(m.created_at),
          kind: "med_created",
          title: `Medição ${compLabel} criada`,
          description: `Bruto ${fmtBRL(Number(m.valor_bruto || 0))}`,
          href: `/medicoes/${m.id}`,
        });
      if (m.enviado_em)
        out.push({
          id: `m-send-${m.id}`,
          at: new Date(m.enviado_em),
          kind: "med_sent",
          title: `Medição ${compLabel} enviada para fiscalização`,
          href: `/medicoes/${m.id}`,
        });
      if (m.validado_fiscal_em)
        out.push({
          id: `m-fis-${m.id}`,
          at: new Date(m.validado_fiscal_em),
          kind: "med_fiscal",
          title: `Medição ${compLabel} validada pelo fiscal`,
          href: `/medicoes/${m.id}`,
        });
      if (m.ratificado_analista_em)
        out.push({
          id: `m-ana-${m.id}`,
          at: new Date(m.ratificado_analista_em),
          kind: "med_analista",
          title: `Medição ${compLabel} ratificada pelo analista`,
          href: `/medicoes/${m.id}`,
        });
      if (m.aprovado_gestor_em)
        out.push({
          id: `m-apr-${m.id}`,
          at: new Date(m.aprovado_gestor_em),
          kind: "med_aprovado",
          title: `Medição ${compLabel} aprovada pelo gestor`,
          description: `Líquido ${fmtBRL(Number(m.valor_liquido || 0))}`,
          badge: { label: "APROVADO", tone: "success" },
          href: `/medicoes/${m.id}`,
        });
    });

    data.sla.forEach((s: any) => {
      const m = measMap.get(s.measurement_id) as any;
      out.push({
        id: `sla-${s.id}`,
        at: new Date(s.created_at),
        kind: "sla",
        title: `Avaliação SLA · ${m?.competencia ?? ""}`,
        description: `Score ${Number(s.score_total).toFixed(2)} · ${s.classificacao} · Glosa ${Number(s.percentual_glosa).toFixed(1)}%`,
        badge: {
          label: s.classificacao ?? "—",
          tone: Number(s.percentual_glosa) > 0 ? "warning" : "success",
        },
        href: m ? `/medicoes/${s.measurement_id}` : undefined,
      });
    });

    data.anomalies.forEach((a: any) => {
      out.push({
        id: `an-${a.id}`,
        at: new Date(a.created_at),
        kind: "anomalia",
        title: `Anomalia: ${a.description ?? a.process_name}`,
        description: a.suggested_action ?? undefined,
        badge: {
          label: a.resolved ? "RESOLVIDA" : (a.severity ?? "ATENÇÃO").toUpperCase(),
          tone: a.resolved ? "success" : a.severity === "critical" ? "danger" : "warning",
        },
      });
    });

    data.logs
      .filter((l: any) => l.status === "error" || l.status === "failed")
      .forEach((l: any) => {
        out.push({
          id: `log-${l.id}`,
          at: new Date(l.created_at),
          kind: "log_falha",
          title: `Falha em ${l.process_name}${l.step_name ? " · " + l.step_name : ""}`,
          description: l.error_message ?? undefined,
          badge: { label: "ERRO", tone: "danger" },
          href: l.measurement_id ? `/medicoes/${l.measurement_id}` : undefined,
        });
      });

    return out.sort((a, b) => b.at.getTime() - a.at.getTime());
  }, [data]);

  const filtered = useMemo(() => {
    const fromTs = from ? new Date(from + "T00:00:00").getTime() : -Infinity;
    const toTs = to ? new Date(to + "T23:59:59").getTime() : Infinity;
    return events.filter((e) => {
      if (filter !== "all" && e.kind !== filter) return false;
      const t = e.at.getTime();
      return t >= fromTs && t <= toTs;
    });
  }, [events, filter, from, to]);

  // Paginação progressiva: renderiza apenas os N eventos mais recentes para
  // manter o DOM leve mesmo com milhares de registros. Um sentinela ao final
  // dispara auto-carregamento via IntersectionObserver ao rolar.
  const PAGE_SIZE = 50;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reseta paginação sempre que o conjunto filtrado muda (filtro/datas/dados).
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, from, to, events]);

  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const hasMore = visibleCount < filtered.length;

  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((n) => Math.min(n + PAGE_SIZE, filtered.length));
        }
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, filtered.length]);

  // agrupa por dia (yyyy-mm-dd) — só sobre os visíveis, para render O(visible)
  const groups = useMemo(() => {
    const m = new Map<string, TimelineEvent[]>();
    visible.forEach((ev) => {
      const k = ev.at.toISOString().slice(0, 10);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(ev);
    });
    return Array.from(m.entries());
  }, [visible]);

  async function exportPdf() {
    if (filtered.length === 0) {
      toast.error("Nenhum evento no intervalo/filtro selecionado.");
      return;
    }
    const { jsPDF, autoTable } = await loadPdf();
    const { prepararFaixaLogos, desenharFaixaLogos } = await import("@/lib/client-logo");
    const faixa = await prepararFaixaLogos({ contractId });
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const dy = desenharFaixaLogos(doc as any, faixa, { top: 16, margin: 40 }) - 30;
    const title = "Timeline de Auditoria";
    const subtitle = contractLabel ?? `Contrato ${contractId.slice(0, 8)}`;
    const filterLabel = FILTERS.find((f) => f.id === filter)?.label ?? "Tudo";
    const periodLabel =
      from || to
        ? `Período: ${from ? new Date(from + "T00:00:00").toLocaleDateString("pt-BR") : "início"} → ${to ? new Date(to + "T00:00:00").toLocaleDateString("pt-BR") : "hoje"}`
        : "Período: todos os registros";

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(title, 40, 48 + dy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(subtitle, 40, 66 + dy);
    doc.text(`Filtro: ${filterLabel}   ·   ${periodLabel}`, 40, 80 + dy);
    doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}   ·   ${filtered.length} evento(s)`, 40, 94 + dy);
    doc.setDrawColor(220);
    doc.line(40, 102 + dy, pageW - 40, 102 + dy);

    const rows = filtered.map((ev) => [
      fmtDt(ev.at),
      KIND_META[ev.kind].label,
      ev.badge?.label ?? "",
      [ev.title, ev.description].filter(Boolean).join("\n"),
    ]);

    autoTable(doc, {
      head: [["Data/Hora", "Tipo", "Status", "Evento"]],
      body: rows,
      startY: 112 + dy,
      margin: { top: 76, left: 40, right: 40 },
      styles: { fontSize: 9, cellPadding: 5, valign: "top", overflow: "linebreak" },
      headStyles: { fillColor: [30, 58, 95], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [245, 247, 250] },
      columnStyles: {
        0: { cellWidth: 90 },
        1: { cellWidth: 95 },
        2: { cellWidth: 70 },
        3: { cellWidth: "auto" },
      },
      didDrawPage: (d: any) => {
        if (d.pageNumber > 1) desenharFaixaLogos(doc as any, faixa, { top: 16, margin: 40 });
        const str = `Página ${doc.getNumberOfPages()}`;
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(str, pageW - 40, doc.internal.pageSize.getHeight() - 20, { align: "right" });
      },
    });

    const safeLabel = (contractLabel ?? contractId).replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60);
    (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Linha do tempo do contrato" });
    doc.save(`timeline-${safeLabel}-${new Date().toISOString().slice(0, 10)}.pdf`);
    toast.success("PDF gerado");
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold">Timeline de auditoria</h3>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Histórico cronológico de alterações, aprovações, SLA e anomalias deste contrato.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="outline" className="h-8 gap-1.5">
                <Download className="h-3.5 w-3.5" /> Exportar PDF
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3">
              <div>
                <div className="text-sm font-semibold">Exportar timeline</div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  O PDF respeita o filtro de tipo e o intervalo abaixo.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-3xs uppercase tracking-wider">De</Label>
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8" />
                </div>
                <div className="space-y-1">
                  <Label className="text-3xs uppercase tracking-wider">Até</Label>
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8" />
                </div>
              </div>
              <div className="flex justify-between gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() => { setFrom(""); setTo(""); }}
                  disabled={!from && !to}
                >
                  Limpar datas
                </Button>
                <Button size="sm" className="h-8 gap-1.5" onClick={exportPdf}>
                  <Download className="h-3.5 w-3.5" /> Gerar PDF
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <div className="flex items-center gap-1 overflow-x-auto">
            <Filter className="mr-1 h-4 w-4 shrink-0 text-muted-foreground" />
            {FILTERS.map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={filter === f.id ? "default" : "outline"}
                onClick={() => setFilter(f.id)}
                className="h-7 shrink-0 px-2 text-xs"
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {(from || to) && (
        <div className="mb-3 inline-flex items-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1 text-xs text-muted-foreground">
          Intervalo aplicado: {from ? new Date(from + "T00:00:00").toLocaleDateString("pt-BR") : "início"} → {to ? new Date(to + "T00:00:00").toLocaleDateString("pt-BR") : "hoje"}
        </div>
      )}


      {isLoading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Carregando histórico…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
          <Clock className="mx-auto mb-2 h-6 w-6 opacity-50" />
          Nenhum evento registrado para o filtro selecionado.
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([day, items]) => (
            <div key={day}>
              <div className="mb-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                {new Date(day + "T00:00:00").toLocaleDateString("pt-BR", {
                  weekday: "short",
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </div>
              <ol className="relative space-y-3 border-l border-border pl-6">
                {items.map((ev) => {
                  const meta = KIND_META[ev.kind];
                  const Icon = meta.icon;
                  const Wrapper: any = ev.href ? "a" : "div";
                  const wrapperProps = ev.href ? { href: ev.href } : {};
                  return (
                    <li key={ev.id} className="relative">
                      <span
                        className={`absolute -left-[34px] top-1 grid h-7 w-7 place-items-center rounded-full bg-background ring-2 ${meta.ring}`}
                      >
                        <Icon className={`h-3.5 w-3.5 ${meta.iconCls}`} />
                      </span>
                      <Wrapper
                        {...wrapperProps}
                        className={`block rounded-md border bg-card p-3 transition-colors ${ev.href ? "hover:border-primary/60 hover:bg-muted/30" : ""}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-3xs font-medium uppercase tracking-wider text-muted-foreground">
                                {meta.label}
                              </span>
                              {ev.badge && (
                                <Badge
                                  className={
                                    ev.badge.tone === "success"
                                      ? "border-success/40 bg-success/10 text-success"
                                      : ev.badge.tone === "warning"
                                        ? "border-gold/40 bg-gold/10 text-foreground"
                                        : ev.badge.tone === "danger"
                                          ? "border-destructive/40 bg-destructive/10 text-destructive"
                                          : ""
                                  }
                                  variant="outline"
                                >
                                  {ev.badge.label}
                                </Badge>
                              )}
                            </div>
                            <div className="mt-1 text-sm font-medium leading-snug">{ev.title}</div>
                            {ev.description && (
                              <div className="mt-1 text-xs text-muted-foreground">{ev.description}</div>
                            )}
                          </div>
                          <div className="shrink-0 text-right text-3xs text-muted-foreground">
                            {fmtDt(ev.at)}
                          </div>
                        </div>
                      </Wrapper>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}

          {hasMore ? (
            <div
              ref={sentinelRef}
              className="flex flex-col items-center gap-2 pt-4 text-xs text-muted-foreground"
            >
              <span>
                Mostrando {visible.length} de {filtered.length} eventos
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={() =>
                  setVisibleCount((n) => Math.min(n + PAGE_SIZE, filtered.length))
                }
              >
                Carregar mais
              </Button>
            </div>
          ) : filtered.length > PAGE_SIZE ? (
            <div className="pt-2 text-center text-xs text-muted-foreground">
              {filtered.length} eventos exibidos
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}
