import * as React from "react";
import { useIsMobile } from "@/hooks/use-mobile";

/**
 * Torna gráficos pesados utilizáveis em mobile:
 * - desktop: renderiza filhos dentro de um wrapper com `className`/`height` informados
 *   (mantenha um <ResponsiveContainer width="100%" height="100%"> como filho)
 * - mobile: força largura mínima (perItem × count) e habilita scroll horizontal,
 *   usando `mobileHeight` como altura fixa do canvas.
 */
export function ChartScroller({
  count,
  perItem = 64,
  minWidth = 420,
  mobileHeight = 280,
  height,
  className = "",
  children,
}: {
  count: number;
  perItem?: number;
  minWidth?: number;
  mobileHeight?: number;
  /** Altura usada em desktop quando não há className de altura */
  height?: number | string;
  /** Classes Tailwind para desktop (ex.: "h-80 xl:h-[26rem]") */
  className?: string;
  children: React.ReactNode;
}) {
  const isMobile = useIsMobile();

  if (!isMobile) {
    if (className) {
      return <div className={className}>{children}</div>;
    }
    return <div style={{ height, width: "100%" }}>{children}</div>;
  }

  const w = Math.max(minWidth, count * perItem);
  return (
    <div className="-mx-2 w-0 min-w-[calc(100%+1rem)] overflow-x-auto overscroll-x-contain px-2" style={{ WebkitOverflowScrolling: "touch" }}>
      <div style={{ width: w, minWidth: w, height: mobileHeight }}>{children}</div>
      {count > 4 && (
        <div className="mt-1 text-center text-3xs uppercase tracking-wider text-muted-foreground">
          ← arraste para ver tudo →
        </div>
      )}
    </div>
  );
}
