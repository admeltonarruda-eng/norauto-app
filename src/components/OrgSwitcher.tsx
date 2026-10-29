import { Link } from "@tanstack/react-router";
import { Building2, Check, ChevronsUpDown, GitBranch, Plus } from "lucide-react";
import { useOrganization } from "@/hooks/use-organization";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function OrgSwitcher() {
  const { organizations, activeBranches, organization, branch, orgId, branchId, setOrgId, setBranchId, loading } =
    useOrganization();

  if (loading) {
    return <div className="hidden h-9 w-40 animate-pulse rounded-md bg-muted sm:block" />;
  }

  if (organizations.length === 0) {
    return (
      <Link
        to="/empresa"
        className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Criar empresa</span>
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Alternar empresa ou filial"
          className="flex max-w-[45vw] items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-left transition-colors hover:bg-muted sm:max-w-[260px]"
        >
          <Building2 className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold leading-tight">
              {organization?.name ?? "Selecionar"}
            </span>
            <span className="block truncate text-[10px] uppercase tracking-wider text-muted-foreground">
              {branch ? branch.name : "Visão consolidada"}
            </span>
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Empresas
        </DropdownMenuLabel>
        {organizations.map((o) => (
          <DropdownMenuItem key={o.id} onClick={() => setOrgId(o.id)} className="gap-2">
            <Building2 className="h-4 w-4" />
            <span className="flex-1 truncate">{o.name}</span>
            {o.id === orgId && <Check className="h-4 w-4 text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Unidade
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => setBranchId(null)} className="gap-2">
          <GitBranch className="h-4 w-4" />
          <span className="flex-1">Visão consolidada (matriz)</span>
          {!branchId && <Check className="h-4 w-4 text-primary" />}
        </DropdownMenuItem>
        {activeBranches.map((b) => (
          <DropdownMenuItem key={b.id} onClick={() => setBranchId(b.id)} className="gap-2">
            <GitBranch className="h-4 w-4" />
            <span className="flex-1 truncate">{b.name}</span>
            {b.id === branchId && <Check className="h-4 w-4 text-primary" />}
          </DropdownMenuItem>
        ))}
        {activeBranches.length === 0 && (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">Nenhuma filial cadastrada</div>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/empresa" className="gap-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Gerenciar empresa e filiais
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
