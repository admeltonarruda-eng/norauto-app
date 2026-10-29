import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { useGlobalBusyCount } from "@/lib/global-busy";

/**
 * Barra de carregamento global, fixa no topo. Acende sempre que houver:
 * - navegação de rota em andamento (TanStack Router)
 * - queries ou mutations ativas (TanStack Query)
 * - operações registradas no contador global (uploads, importações, etc.)
 */
export function GlobalLoadingBar() {
  const routerStatus = useRouterState({ select: (s) => s.status });
  const isFetching = useIsFetching();
  const isMutating = useIsMutating();
  const busy = useGlobalBusyCount();
  const active = routerStatus === "pending" || isFetching > 0 || isMutating > 0 || busy > 0;

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let hide: ReturnType<typeof setTimeout> | undefined;

    if (active) {
      setVisible(true);
      setProgress((p) => (p < 10 ? 15 : p));
      timer = setInterval(() => {
        setProgress((p) => {
          if (p >= 90) return p;
          // desacelera conforme avança
          const inc = p < 50 ? 8 : p < 75 ? 4 : 1.5;
          return Math.min(90, p + inc);
        });
      }, 250);
    } else {
      setProgress(100);
      hide = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 350);
    }

    return () => {
      if (timer) clearInterval(timer);
      if (hide) clearTimeout(hide);
    };
  }, [active]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] bg-transparent"
    >
      <div
        className="h-full bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.6)] transition-[width,opacity] duration-300 ease-out"
        style={{
          width: `${progress}%`,
          opacity: progress >= 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
