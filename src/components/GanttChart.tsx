import * as React from "react";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";

export type GanttItem = {
  id: string;
  label: string;
  start: Date | null;
  end: Date | null;
  progress?: number | null; // 0..1
  status?: "ok" | "warning" | "danger" | "neutral";
  value?: number | null;
  href?: string;
};

/**
 * Gantt simples (think-cell style) — uma barra por contrato com vigência + % de tempo decorrido.
 */
export function GanttChart({
  title,
  subtitle,
  items,
  today = new Date(),
}: {
  title: string;
  subtitle?: string;
  items: GanttItem[];
  today?: Date;
}) {
  const valid = items.filter((i) => i.start && i.end);
  if (valid.length === 0) {
    return (
      <Card className="p-6">
        <header className="mb-3">
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </header>
        <p className="text-sm text-muted-foreground">Sem contratos com vigência definida.</p>
      </Card>
    );
  }

  const minDate = new Date(Math.min(...valid.map((i) => i.start!.getTime())));
  const maxDate = new Date(Math.max(...valid.map((i) => i.end!.getTime())));
  // pad 5%
  const span = Math.max(1, maxDate.getTime() - minDate.getTime());
  const pad = span * 0.03;
  const left = new Date(minDate.getTime() - pad);
  const right = new Date(maxDate.getTime() + pad);
  const total = right.getTime() - left.getTime();

  const pct = (d: Date) => ((d.getTime() - left.getTime()) / total) * 100;

  // Ticks anuais
  const yearTicks: { date: Date; label: string }[] = [];
  for (let y = left.getFullYear(); y <= right.getFullYear() + 1; y++) {
    const d = new Date(y, 0, 1);
    if (d >= left && d <= right) yearTicks.push({ date: d, label: String(y) });
  }

  const statusColor = (s?: string) => {
    switch (s) {
      case "danger": return "var(--destructive)";
      case "warning": return "var(--warning, var(--gold))";
      case "ok": return "var(--success)";
      default: return "var(--accent)";
    }
  };

  return (
    <Card className="p-6">
      <header className="mb-4">
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </header>

      <div className="relative">
        {/* Header escala */}
        <div className="relative ml-[180px] mb-2 h-5 border-b border-border/60">
          {yearTicks.map((t) => (
            <div
              key={t.label}
              className="absolute top-0 -translate-x-1/2 text-[10px] font-mono text-muted-foreground"
              style={{ left: `${pct(t.date)}%` }}
            >
              <span className="absolute -bottom-0.5 left-1/2 h-2 w-px -translate-x-1/2 bg-border" />
              {t.label}
            </div>
          ))}
          {today >= left && today <= right && (
            <div
              className="absolute top-0 h-5 border-l-2 border-destructive/70"
              style={{ left: `${pct(today)}%` }}
              title="Hoje"
            />
          )}
        </div>

        {/* Linhas */}
        <div className="space-y-1.5">
          {valid.map((i) => {
            const startPct = pct(i.start!);
            const widthPct = pct(i.end!) - startPct;
            const elapsed = i.progress != null ? Math.max(0, Math.min(1, i.progress)) : null;
            const RowContent = (
              <>
                <div className="w-[180px] flex-shrink-0 truncate pr-2 text-xs font-medium" title={i.label}>
                  {i.label}
                </div>
                <div className="relative h-6 flex-1 rounded-sm bg-muted/30">
                  {/* hoje vertical line dentro de cada linha */}
                  {today >= left && today <= right && (
                    <div
                      className="absolute top-0 z-10 h-full border-l border-destructive/40"
                      style={{ left: `${pct(today)}%` }}
                    />
                  )}
                  <div
                    className="absolute top-0 h-full rounded-sm"
                    style={{
                      left: `${startPct}%`,
                      width: `${widthPct}%`,
                      background: statusColor(i.status),
                      opacity: 0.25,
                    }}
                  />
                  {elapsed != null && (
                    <div
                      className="absolute top-0 h-full rounded-sm"
                      style={{
                        left: `${startPct}%`,
                        width: `${widthPct * elapsed}%`,
                        background: statusColor(i.status),
                      }}
                    />
                  )}
                  <div
                    className="absolute top-0 flex h-full items-center px-1.5 text-[10px] font-mono font-semibold text-foreground"
                    style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                  >
                    {widthPct > 12 && (
                      <span className="truncate">
                        {i.value != null ? formatMoney(i.value, { compact: true, digits: 0 }) : ""}
                      </span>
                    )}
                  </div>
                </div>
              </>
            );
            return (
              <div key={i.id} className="flex items-center">
                {i.href ? (
                  <a href={i.href} className="flex w-full items-center hover:bg-muted/30">{RowContent}</a>
                ) : RowContent}
              </div>
            );
          })}
        </div>

        {/* Legenda */}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--success)" }} /> No prazo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--warning, var(--gold))" }} /> Vence em ≤60 dias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--destructive)" }} /> Vencido
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-px bg-destructive" /> Hoje
          </span>
        </div>
      </div>
    </Card>
  );
}
