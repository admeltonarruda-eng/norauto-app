import * as React from "react";
import { Card } from "@/components/ui/card";
import { formatMoney, formatPercent } from "@/lib/format";

export type MekkoSegment = {
  label: string;
  sublabel?: string;
  value: number;
};

/**
 * Mekko bar (think-cell style) — 100% stacked horizontal bar.
 * Cada segmento mostra largura proporcional ao valor + rótulo embutido.
 * Ideal para mostrar composição (rateio por CC, por fornecedor, etc.).
 */
export function MekkoShareBar({
  title,
  subtitle,
  segments,
  total: explicitTotal,
  showLegend = true,
  height = 56,
  emptyMessage = "Sem dados para exibir.",
}: {
  title: string;
  subtitle?: string;
  segments: MekkoSegment[];
  total?: number;
  showLegend?: boolean;
  height?: number;
  emptyMessage?: string;
}) {
  const filtered = segments.filter((s) => Math.abs(s.value) > 0.0001);
  const total = explicitTotal ?? filtered.reduce((s, x) => s + x.value, 0);

  // Paleta navy-aware com bom contraste
  const palette = [
    "var(--primary)",
    "var(--accent)",
    "var(--success)",
    "var(--gold, var(--accent))",
    "var(--destructive)",
    "var(--warning, var(--gold, var(--accent)))",
    "color-mix(in oklab, var(--primary) 60%, white)",
    "color-mix(in oklab, var(--accent) 50%, white)",
    "color-mix(in oklab, var(--primary) 30%, white)",
    "color-mix(in oklab, var(--accent) 80%, var(--primary))",
  ];

  if (filtered.length === 0 || total <= 0) {
    return (
      <Card className="p-6">
        <header className="mb-3">
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </header>
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      </Card>
    );
  }

  // Ordenar por valor desc para leitura natural
  const sorted = [...filtered].sort((a, b) => b.value - a.value);

  return (
    <Card className="p-6">
      <header className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="text-right">
          <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Total</div>
          <div className="font-mono text-base font-semibold tabular-nums">{formatMoney(total)}</div>
        </div>
      </header>

      <div
        className="flex w-full overflow-hidden rounded-md border border-border/60"
        style={{ height }}
      >
        {sorted.map((s, i) => {
          const pct = (s.value / total) * 100;
          const color = palette[i % palette.length];
          const showLabel = pct >= 8;
          return (
            <div
              key={`${s.label}-${i}`}
              title={`${s.label} — ${formatMoney(s.value)} (${formatPercent(pct)})`}
              className="flex items-center justify-center overflow-hidden border-r border-background/40 px-2 text-[11px] font-semibold text-primary-foreground last:border-r-0"
              style={{ width: `${pct}%`, background: color }}
            >
              {showLabel && (
                <span className="truncate">
                  {formatPercent(pct, pct >= 20 ? 0 : 1)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {showLegend && (
        <div className="mt-4 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((s, i) => {
            const pct = (s.value / total) * 100;
            return (
              <div key={`leg-${i}`} className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: palette[i % palette.length] }} />
                <span className="flex-1 truncate" title={s.label}>
                  <span className="font-mono text-[11px]">{s.label}</span>
                  {s.sublabel && <span className="ml-1 text-muted-foreground">{s.sublabel}</span>}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{formatPercent(pct, 1)}</span>
                <span className="font-mono text-[11px] tabular-nums">{formatMoney(s.value, { compact: true, digits: 0 })}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
