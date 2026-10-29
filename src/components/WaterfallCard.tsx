import * as React from "react";
import { Card } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList, ReferenceLine } from "recharts";
import { formatMoney } from "@/lib/format";
import { ChartScroller } from "@/components/ChartScroller";

export type WaterfallStep = {
  label: string;
  value: number; // positivo = entrada, negativo = saída; total = absoluto
  type?: "start" | "delta" | "total";
};

/**
 * Gráfico cascata (think-cell style): mostra como o valor evolui passo a passo.
 * Implementado com Recharts: barra "base" invisível + barra "delta" colorida.
 */
export function WaterfallCard({
  title,
  subtitle,
  steps,
  height = 280,
}: {
  title: string;
  subtitle?: string;
  steps: WaterfallStep[];
  height?: number;
}) {
  // Calcula bases acumuladas
  let running = 0;
  const data = steps.map((s) => {
    const type = s.type ?? "delta";
    if (type === "start") {
      running = s.value;
      return { name: s.label, base: 0, delta: s.value, total: s.value, kind: "start" as const };
    }
    if (type === "total") {
      const v = s.value;
      running = v;
      return { name: s.label, base: 0, delta: v, total: v, kind: "total" as const };
    }
    const v = s.value;
    if (v >= 0) {
      const row = { name: s.label, base: running, delta: v, total: running + v, kind: "up" as const };
      running += v;
      return row;
    } else {
      const row = { name: s.label, base: running + v, delta: -v, total: running + v, kind: "down" as const };
      running += v;
      return row;
    }
  });

  const maxTotal = Math.max(...data.map((d) => Math.max(d.base + d.delta, d.total)));
  const colorOf = (kind: string) => {
    switch (kind) {
      case "start": return "var(--primary)";
      case "total": return "var(--accent)";
      case "up": return "var(--success)";
      case "down": return "var(--destructive)";
      default: return "var(--muted)";
    }
  };

  return (
    <Card className="p-4 sm:p-6">
      <header className="mb-4">
        <h3 className="font-display text-base font-semibold sm:text-lg">{title}</h3>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </header>
      <ChartScroller count={data.length} perItem={72} minWidth={420} height={height}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 16, left: 8, bottom: 8 }}>
            <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis fontSize={11} tickFormatter={(v) => formatMoney(v, { compact: true, digits: 0 })} tickLine={false} axisLine={false} width={70} />
            <Tooltip
              cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
              }}
              formatter={(_v: any, _name: any, item: any) => {
                const d = item?.payload;
                if (!d) return null;
                if (d.kind === "start" || d.kind === "total") return [formatMoney(d.total), d.name];
                const sign = d.kind === "up" ? "+" : "−";
                return [`${sign}${formatMoney(d.delta)}`, "Variação"];
              }}
              labelFormatter={() => ""}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            {/* Base invisível para empilhar */}
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="delta" stackId="w" radius={[4, 4, 0, 0]} maxBarSize={64}>
              {data.map((d, i) => (
                <Cell key={i} fill={colorOf(d.kind)} />
              ))}
              <LabelList
                dataKey="delta"
                position="top"
                formatter={(v: number) => formatMoney(v, { compact: true, digits: 0 })}
                style={{ fontSize: 10, fontWeight: 600, fill: "var(--foreground)" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartScroller>
      {/* Legenda */}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground sm:gap-4">
        <Legend color="var(--primary)" label="Início" />
        <Legend color="var(--success)" label="Entrada" />
        <Legend color="var(--destructive)" label="Dedução" />
        <Legend color="var(--accent)" label="Total" />
      </div>
    </Card>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
