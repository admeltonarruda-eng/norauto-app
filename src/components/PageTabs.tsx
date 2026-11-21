import { Link, useRouterState } from "@tanstack/react-router";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

export type PageTab = { to: string; label: string; icon?: ComponentType<{ className?: string }> };

/** Abas que unem telas irmãs (ex.: Painel executivo + Dashboard) em uma única entrada do menu. */
export const PAINEIS_TABS: PageTab[] = [
  { to: "/dashboard", label: "Visão geral" },
  { to: "/executivo", label: "Visão executiva" },
  { to: "/receita", label: "Receita por contrato" },
  { to: "/por-filial", label: "Por filial" },
  { to: "/relatorios", label: "Relatórios da frota" },
];

export const MEDICOES_TABS: PageTab[] = [
  { to: "/medicoes", label: "Fluxo (Kanban)" },
  { to: "/medicoes/andamento", label: "Em andamento" },
];

export function PageTabs({ tabs, className }: { tabs: PageTab[]; className?: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "") || "/";
  return (
    <nav
      aria-label="Abas da tela"
      className={cn("inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-muted/50 p-1", className)}
    >
      {tabs.map((t) => {
        const active = pathname === t.to;
        return (
          <Link
            key={t.to}
            to={t.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.icon && <t.icon className="h-4 w-4" aria-hidden />}
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
