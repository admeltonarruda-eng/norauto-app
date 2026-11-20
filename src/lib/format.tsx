import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Formatadores unificados — padrão think-cell:
 * - sempre pt-BR
 * - cor automática por sinal (positivo/negativo)
 * - precisão controlada (3 casas no cálculo, 2 na exibição padrão)
 */

/** Valor ausente (null, undefined, vazio ou não numérico) — exibido como "—", nunca como zero. */
export const AUSENTE = "—";
export const ehAusente = (n: unknown) => n == null || n === "" || !Number.isFinite(Number(n));

/** R$ com centavos: mínimo 2 e até 3 casas (ex.: R$ 6,52 · R$ 6,525). Ausente → "—". Só exibição. */
export const brlValor = (n: number | null | undefined) =>
  ehAusente(n) ? AUSENTE : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });

export const formatMoney = (n: number | null | undefined, opts?: { compact?: boolean; digits?: number }) => {
  if (ehAusente(n)) return AUSENTE;
  const value = Number(n);
  if (opts?.compact && Math.abs(value) >= 1000) {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toFixed(1)}k`;
  }
  if (opts?.digits == null) return brlValor(value);
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: opts.digits, maximumFractionDigits: opts.digits });
};

export const formatPercent = (n: number | null | undefined, digits = 1) =>
  ehAusente(n) ? AUSENTE : `${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

export const formatNumber = (n: number | null | undefined, digits = 0) =>
  ehAusente(n) ? AUSENTE : Number(n).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function Money({ value, compact, digits, className }: { value: number | null | undefined; compact?: boolean; digits?: number; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{formatMoney(value, { compact, digits })}</span>;
}

export function Percent({ value, digits = 1, className }: { value: number | null | undefined; digits?: number; className?: string }) {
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
        <span className="text-3xs opacity-80">({pct > 0 ? "+" : ""}{pct.toFixed(1)}%)</span>
      )}
    </span>
  );
}
