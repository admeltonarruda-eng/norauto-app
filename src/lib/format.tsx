import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Formatadores unificados — padrão think-cell:
 * - sempre pt-BR
 * - cor automática por sinal (positivo/negativo)
 * - precisão controlada (3 casas no cálculo, 2 na exibição padrão)
 */

export const formatMoney = (n: number, opts?: { compact?: boolean; digits?: number }) => {
  const value = Number(n) || 0;
  if (opts?.compact && Math.abs(value) >= 1000) {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toFixed(1)}k`;
  }
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: opts?.digits ?? 2,
    maximumFractionDigits: opts?.digits ?? 2,
  });
};

export const formatPercent = (n: number, digits = 1) =>
  `${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

export const formatNumber = (n: number, digits = 0) =>
  (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function Money({ value, compact, digits, className }: { value: number; compact?: boolean; digits?: number; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{formatMoney(value, { compact, digits })}</span>;
}

export function Percent({ value, digits = 1, className }: { value: number; digits?: number; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{formatPercent(value, digits)}</span>;
}

/**
 * Delta — mostra Δ absoluto com sinal e cor.
 * invert=true: valores negativos são "bons" (ex.: redução de glosa).
 */
export function Delta({
  value,
  base,
  mode = "money",
  invert = false,
  className,
}: {
  value: number;
  base?: number;
  mode?: "money" | "percent" | "number";
  invert?: boolean;
  className?: string;
}) {
  const delta = base != null ? value - base : value;
  const pct = base && base !== 0 ? (delta / Math.abs(base)) * 100 : null;
  const isPositive = delta > 0;
  const isNegative = delta < 0;
  const good = invert ? isNegative : isPositive;
  const bad = invert ? isPositive : isNegative;
  const color = good ? "text-success" : bad ? "text-destructive" : "text-muted-foreground";
  const arrow = isPositive ? "▲" : isNegative ? "▼" : "■";
  const fmt = mode === "money" ? formatMoney(Math.abs(delta)) : mode === "percent" ? formatPercent(Math.abs(delta)) : formatNumber(Math.abs(delta));
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums", color, className)}>
      <span aria-hidden>{arrow}</span>
      {fmt}
      {pct != null && Number.isFinite(pct) && (
        <span className="text-[10px] opacity-80">({pct > 0 ? "+" : ""}{pct.toFixed(1)}%)</span>
      )}
    </span>
  );
}
