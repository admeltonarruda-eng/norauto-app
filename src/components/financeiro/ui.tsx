import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { variacao } from "@/lib/comparacao";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";

/** Comparação real (período anterior); sem ela o card avisa "Sem base de comparação" — nunca inventa referência. */
export type ComparacaoKpi = { atual: number | null | undefined; anterior: number | null | undefined; rotulo: string; formato: (n: number) => string; melhorQuando?: "maior" | "menor" | "neutro";
  /** Detalhe "Como foi calculado": datas e regra usadas nos dois lados da comparação. */
  periodoAtual?: string; periodoAnterior?: string; regra?: string };

export function Kpi({ titulo, valor, sub, tom, alerta, link, comparacao, periodo, fonte = "Fluxo de caixa (planilhas NRT/LOG)" }: { titulo: string; valor: ReactNode; sub?: ReactNode; tom?: "bom" | "ruim" | "atencao"; alerta?: string; link?: ReactNode; comparacao?: ComparacaoKpi; periodo?: ReactNode; fonte?: ReactNode }) {
  const cls = tom === "ruim" ? "text-destructive" : tom === "bom" ? "text-success" : tom === "atencao" ? "text-warning-foreground" : "text-foreground";
  return (
    <Card className="p-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={`mt-1 break-words text-base font-bold sm:text-xl tabular-nums leading-tight ${cls}`}>{valor}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
      <Variacao c={comparacao} />
      {tom === "ruim" && alerta && <p role="note" className="mt-1.5 border-t pt-1.5 text-xs text-destructive">Por que está vermelho: {alerta}</p>}
      {tom === "ruim" && link && <div className="mt-1 text-xs font-medium text-primary underline-offset-2 hover:underline">{link}</div>}
      <p className="mt-2 border-t pt-1.5 text-2xs text-muted-foreground">{[periodo, fonte].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && " · "}{x}</span>)}</p>
    </Card>
  );
}

export function Estado({ carregando, erro, vazio, children, onRetry }: { carregando: boolean; erro: unknown; vazio: boolean; children: ReactNode; onRetry?: () => void }) {
  if (erro) return <QueryErrorCard error={erro} onRetry={onRetry} />;
  if (carregando) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>;
  if (vazio) return <Card className="p-6 text-sm text-muted-foreground">Ainda não há lançamentos. Use "Ler planilhas agora" para trazer o fluxo de caixa do SharePoint.</Card>;
  return <>{children}</>;
}

export const valorCls = (n: number) => (n < 0 ? "text-destructive" : "");

function Variacao({ c }: { c: ComparacaoKpi | undefined }) {
  const d = variacao(c?.atual, c?.anterior);
  if (!c || d == null) return <><p className="mt-1 text-xs text-muted-foreground" title="Os dados não trazem período anterior nem meta para este número.">Sem base de comparação</p>{c && <Detalhe c={c} d={null} />}</>;
  const bom = c.melhorQuando === "neutro" || d === 0 ? null : c.melhorQuando === "menor" ? d < 0 : d > 0;
  const Seta = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return (<>
    <p className={`mt-1 inline-flex items-center gap-1 text-xs font-medium ${bom === null ? "text-muted-foreground" : bom ? "text-success" : "text-destructive"}`}>
      <Seta className="h-3.5 w-3.5" aria-hidden />{d > 0 ? "+" : d < 0 ? "−" : ""}{c.formato(Math.abs(d))}
      <span className="font-normal text-muted-foreground">{c.rotulo} ({c.formato(c.anterior as number)})</span>
    </p>
    <Detalhe c={c} d={d} /></>
  );
}

function Detalhe({ c, d }: { c: ComparacaoKpi; d: number | null }) {
  if (!c.periodoAtual && !c.periodoAnterior && !c.regra) return null;
  const f = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : c.formato(n));
  return (
    <details className="mt-1 text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none text-primary">Como foi calculado</summary>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        <dt>Atual</dt><dd className="tabular-nums">{c.periodoAtual ?? "—"}: {f(c.atual)}</dd>
        <dt>Anterior</dt><dd className="tabular-nums">{c.periodoAnterior ?? "—"}: {d == null ? "sem dados suficientes" : f(c.anterior)}</dd>
        {d != null && <><dt>Diferença</dt><dd className="tabular-nums">{d > 0 ? "+" : d < 0 ? "−" : ""}{f(Math.abs(d))}</dd></>}
      </dl>
      {c.regra && <p className="mt-1">{c.regra}</p>}
    </details>
  );
}
