import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";

/** Cabeçalho padrão: breadcrumb acima, título, descrição; ações secundárias antes da primária, sempre à direita. */
export function PageHeader({ titulo, descricao, icone, breadcrumb, acaoPrimaria, acoesSecundarias, extra, embutida, children }: {
  titulo: ReactNode; descricao?: ReactNode; icone?: LucideIcon;
  breadcrumb?: { rotulo: string; to?: string }[]; acaoPrimaria?: ReactNode; acoesSecundarias?: ReactNode;
  extra?: ReactNode; embutida?: boolean; children: ReactNode;
}) {
  const topo = breadcrumb?.length ? (
    <nav aria-label="Caminho" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      {breadcrumb.map((b, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-3 w-3" aria-hidden />}
          {b.to ? <Link to={b.to} className="hover:text-foreground hover:underline">{b.rotulo}</Link> : <span aria-current="page">{b.rotulo}</span>}
        </span>
      ))}
    </nav>
  ) : undefined;
  const acoes = acaoPrimaria || acoesSecundarias ? <>{acoesSecundarias}{acaoPrimaria}</> : undefined;
  return <PaginaInterna titulo={titulo} descricao={descricao} icone={icone} acoes={acoes} topo={topo} extra={extra} embutida={embutida}>{children}</PaginaInterna>;
}
