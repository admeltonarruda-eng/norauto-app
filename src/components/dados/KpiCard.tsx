import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AUSENTE } from "@/lib/format";

/** Card de indicador (regra: valor + comparação com período anterior ou meta + variação com cor + rodapé período/fonte;
 *  sem histórico/meta nos dados mostra "Sem base de comparação", nunca uma referência inventada).
 *  Card de indicador. `valor` já vem formatado pela tela (o card não calcula nada).
 *  `variacao`: número já calculado (ex.: +4,2) com rótulo; `melhorQuando` define a cor semântica. */
export function KpiCard({ titulo, valor, unidade, variacao, meta, sparkline, periodo, fonte, href, hrefSearch, tom, dica, extra, className }: {
  titulo: ReactNode; valor: ReactNode; unidade?: ReactNode;
  variacao?: { valor: number | null | undefined; rotulo: ReactNode; texto?: ReactNode; melhorQuando?: "maior" | "menor" | "neutro" };
  /** Meta real vinda dos dados (nunca inventada). */
  meta?: { valor: number; texto: ReactNode; atingida: boolean };
  sparkline?: readonly number[]; periodo?: ReactNode; fonte?: ReactNode;
  href?: string; hrefSearch?: Record<string, unknown>;
  /** Tom do valor principal quando a tela já decidiu um estado (ex.: alerta). */
  tom?: "perigo" | "atencao" | "sucesso"; dica?: ReactNode; extra?: ReactNode; className?: string;
}) {
  const v = variacao?.valor;
  const temV = v != null && Number.isFinite(v);
  const dir = !temV ? 0 : v > 0 ? 1 : v < 0 ? -1 : 0;
  const bom = variacao?.melhorQuando === "menor" ? dir < 0 : variacao?.melhorQuando === "neutro" ? null : dir > 0;
  const corV = !temV || dir === 0 || bom === null ? "text-muted-foreground" : bom ? "text-success" : "text-destructive";
  const Seta = dir > 0 ? ArrowUpRight : dir < 0 ? ArrowDownRight : Minus;
  const corValor = tom === "perigo" ? "text-destructive" : tom === "atencao" ? "text-attention" : tom === "sucesso" ? "text-success" : "text-foreground";
  return (
    <Card className={cn("flex flex-col gap-1 p-4", className)}>
      <div className="text-xs font-medium text-muted-foreground">{titulo}</div>
      <div className="flex items-baseline gap-1">
        <span className={cn("font-mono text-2xl font-semibold tabular-nums", corValor)}>{valor ?? AUSENTE}</span>
        {unidade && <span className="text-xs text-muted-foreground">{unidade}</span>}
      </div>
      {variacao && temV && (
        <div className={cn("inline-flex items-center gap-1 text-xs font-medium", corV)}>
          <Seta className="h-3.5 w-3.5" aria-hidden />
          <span>{temV ? (variacao.texto ?? `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`) : AUSENTE}</span>
          <span className="text-muted-foreground">{variacao.rotulo}</span>
        </div>
      )}
      {meta && (
        <div className={cn("text-xs font-medium", meta.atingida ? "text-success" : "text-destructive")}>Meta {meta.texto} · {meta.atingida ? "atingida" : "não atingida"}</div>
      )}
      {!temV && !meta && (
        <div className="text-xs text-muted-foreground" title="Não há período anterior nem meta registrada nos dados para comparar este número.">Sem base de comparação</div>
      )}
      {sparkline && sparkline.length > 1 && <Sparkline pontos={sparkline} />}
      {dica && <div className="text-xs text-muted-foreground">{dica}</div>}
      {extra}
      {(periodo || fonte || href) && (
        <div className="mt-auto flex items-center justify-between gap-2 border-t pt-2 text-2xs text-muted-foreground">
          <span>{[periodo, fonte].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && " · "}{x}</span>)}</span>
          {href && <Link to={href} search={hrefSearch as never} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">Detalhar<ArrowRight className="h-3 w-3" /></Link>}
        </div>
      )}
    </Card>
  );
}

function Sparkline({ pontos }: { pontos: readonly number[] }) {
  const min = Math.min(...pontos), max = Math.max(...pontos), amp = max - min || 1;
  const d = pontos.map((p, i) => `${(i / (pontos.length - 1)) * 100},${28 - ((p - min) / amp) * 26}`).join(" ");
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full text-primary" aria-hidden><polyline points={d} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}
