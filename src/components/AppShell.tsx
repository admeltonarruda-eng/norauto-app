import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { Link, Navigate, useRouterState } from "@tanstack/react-router";
import { LifeBuoy,
  LayoutDashboard,
  FileText,
  Award,
  Users,
  LogOut,
  Truck,
  Settings2,
  ChevronsUpDown,
  ShieldCheck,
  KanbanSquare, ListChecks,
  Brain,
  TrendingUp,
  Search,
  Sparkles,
  Gauge,
  Receipt,
} from "lucide-react";
import { Bot, Building2, Landmark, BadgeDollarSign, CalendarClock, CalendarRange, FolderUp, HardHat, MailCheck, Shirt, Wrench, Cog, BarChart3, CircleDot, Fuel, SearchCheck } from "lucide-react";
import { FilialSwitcher } from "@/components/FilialSwitcher";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationCenter } from "@/components/NotificationCenter";
import { useAuth, type AppRole } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { MODULOS, moduloDoCaminho } from "@/lib/permissoes";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: AppRole[];
  /** Outras telas (abas) que também acendem este item. */
  also?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    label: "Visão geral",
    items: [
      { to: "/dashboard", label: "Painéis", icon: LayoutDashboard, also: ["/executivo", "/receita", "/por-filial"] },
      { to: "/contratos/painel", label: "Painel de contratos", icon: Gauge },
    ],
  },
  {
    label: "Medições",
    items: [
      { to: "/medicoes/processo", label: "Nova medição guiada", icon: ListChecks },
      { to: "/medicoes/importar-lote", label: "Importar BMs em lote", icon: FolderUp, roles: ["admin", "gestor", "fiscal"] },
      { to: "/medicoes/conferencia-ia", label: "Conferência de BM (IA)", icon: Sparkles },
      { to: "/medicoes", label: "Acompanhamento", icon: KanbanSquare, also: ["/medicoes/andamento"] },
      { to: "/medicoes/automacao", label: "Medições automáticas", icon: Bot },
      { to: "/medicoes/emails", label: "E-mails enviados", icon: MailCheck, roles: ["admin", "gestor", "gerente_geral"] },
    ],
  },
  {
    label: "Contratos e faturamento",
    items: [
      { to: "/contratos", label: "Contratos", icon: FileText },
      { to: "/contratos/repactuacao", label: "Repactuação de combustível", icon: Fuel },
      { to: "/contratos/faturamento-mensal", label: "Faturamento por contrato", icon: CalendarRange },
      { to: "/faturamento", label: "Faturamento", icon: Receipt },
      { to: "/orcamento", label: "Orçamento (BP)", icon: TrendingUp },
      { to: "/relatorios", label: "Relatórios executivos", icon: BarChart3, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { to: "/financeiro", label: "Fluxo de caixa", icon: Landmark },
      { to: "/financiamento", label: "Financiamento", icon: BadgeDollarSign },
    ],
  },
  {
    label: "RH",
    items: [
      { to: "/folha", label: "Folha por tomador", icon: Users },
    ],
  },
  {
    label: "Controle de manutenção",
    items: [
      { to: "/painel-manutencao", label: "Painel de manutenção", icon: BarChart3, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/custos-manutencao", label: "Custos por contrato", icon: Receipt, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/gestao-frota", label: "Gestão da frota", icon: Truck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/manutencao", label: "Manutenção da frota", icon: Cog, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/frota", label: "Frota e vida útil de peças", icon: Wrench, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/pneus", label: "Gestão de pneus", icon: CircleDot, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/abastecimento", label: "Abastecimento", icon: Fuel, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Controle",
    items: [
      { to: "/sla", label: "SLA / Avaliação", icon: Award },
      { to: "/inconsistencias", label: "Inconsistências", icon: SearchCheck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/automacoes", label: "Saúde das automações", icon: SearchCheck, roles: ["admin", "gestor", "gerente_geral"] },
      { to: "/auditoria", label: "Auditoria", icon: ShieldCheck },
      { to: "/sgg", label: "SGG — Segurança e auditorias", icon: HardHat, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/epi", label: "EPI e uniformes", icon: Shirt, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/escalas", label: "Escalas de motoristas", icon: CalendarClock, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/assistente", label: "Assistente IA", icon: Brain },
    ],
  },
  {
    label: "Central de chamados",
    items: [
      { to: "/chamados", label: "Chamados", icon: LifeBuoy, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Administração",
    items: [
      { to: "/regras", label: "Regras de Medição", icon: Settings2, roles: ["admin", "gestor"] },
      { to: "/filiais", label: "Matriz e filiais", icon: Building2, roles: ["admin"] },
      { to: "/admin", label: "Usuários", icon: Users, roles: ["admin"] },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/dashboard": "Painéis · Visão geral",
  "/contratos/painel": "Painel de contratos",
  "/medicoes/automacao": "Medições automáticas",
  "/medicoes/importar-lote": "Importar BMs em lote",
  "/medicoes/emails": "E-mails enviados",
  "/faturamento": "Faturamento",
  "/executivo": "Painéis · Visão executiva",
  "/receita": "Painéis · Receita por contrato",
  "/por-filial": "Painéis · Por filial",
  "/contratos": "Contratos",
  "/contratos/repactuacao": "Repactuação de combustível",
  "/medicoes/andamento": "Acompanhamento · Em andamento",
  "/medicoes": "Acompanhamento · Kanban",
  "/orcamento": "Orçamento (BP) · Orçado × Realizado",
  "/sla": "SLA · Avaliação de Desempenho",
  "/auditoria": "Auditoria de Medições",
  "/inconsistencias": "Relatório de inconsistências",
  "/automacoes": "Saúde das automações",
  "/sgg": "SGG · Segurança e auditorias",
  "/epi": "EPI e uniformes",
  "/escalas": "Escalas de motoristas",
  "/financeiro": "Financeiro · Fluxo de caixa",
  "/financiamento": "Financeiro · Financiamento da frota",
  "/folha": "RH · Folha por tomador",
  "/frota": "Frota e vida útil de peças",
  "/manutencao": "Manutenção da frota",
  "/painel-manutencao": "Painel de manutenção e custos",
  "/custos-manutencao": "Custos de manutenção por contrato",
  "/relatorios": "Relatórios executivos",
  "/gestao-frota": "Gestão da frota",
  "/pneus": "Gestão de pneus",
  "/abastecimento": "Gestão de abastecimento",
  "/regras": "Regras de Medição",
  "/admin": "Usuários",
  "/filiais": "Matriz e filiais",
  "/assistente": "Assistente IA",
};

function getPageTitle(pathname: string): string {
  const match = Object.keys(TITLES)
    .sort((a, b) => b.length - a.length)
    .find((p) => pathname.startsWith(p));
  return match ? TITLES[match] : "Norauto Gestão";
}

function AppSidebar() {
  const { user, roles, signOut, isAnyRole } = useAuth();
  const { state } = useSidebar();
  const { pode, ready: permReady } = usePermissoes();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Acende só o item mais específico (ex.: "Nova medição guiada" não acende "Acompanhamento").
  const allPaths = NAV.flatMap((g) => g.items.flatMap((i) => [i.to, ...(i.also ?? [])]));
  const matches = (p: string) => pathname === p || pathname.startsWith(p + "/");
  const best = allPaths.filter(matches).sort((a, b) => b.length - a.length)[0];
  const isActive = (to: string) => {
    const item = NAV.flatMap((g) => g.items).find((i) => i.to === to);
    return !!best && (to === best || !!item?.also?.includes(best));
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-background shadow-sm">
            <img src={logoNorauto.url} alt="Norauto" className="h-full w-full object-contain" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-display text-base leading-tight text-sidebar-foreground">Norauto · Gestão</div>
              <div className="truncate text-[11px] uppercase tracking-wider text-sidebar-foreground/60">Contratos · Frota · Operação</div>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {NAV.map((group) => {
          const visible = group.items.filter((i) => {
            const m = moduloDoCaminho(i.to);
            if (m && permReady) return pode(m, "ver");
            return !i.roles || isAnyRole(i.roles);
          });
          if (visible.length === 0) return null;
          return (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visible.map((it) => {
                    const Icon = it.icon;
                    const active = isActive(it.to);
                    return (
                      <SidebarMenuItem key={it.to}>
                        <SidebarMenuButton asChild isActive={active} tooltip={it.label}>
                          <Link to={it.to}>
                            <Icon className="h-4 w-4" />
                            <span>{it.label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-sidebar-accent">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/20 text-sidebar-primary-foreground">
                <span className="text-xs font-semibold">
                  {(user?.email?.[0] ?? "?").toUpperCase()}
                </span>
              </div>
              {!collapsed && (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-sidebar-foreground">{user?.email}</div>
                    <div className="truncate text-[10px] uppercase tracking-wider text-sidebar-foreground/60">
                      {roles.length > 0 ? roles.map((r) => r.replace(/_/g, " ")).join(" · ") : "Sem perfil"}
                    </div>
                  </div>
                  <ChevronsUpDown className="h-3.5 w-3.5 text-sidebar-foreground/60" />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" className="w-56">
            <DropdownMenuLabel className="text-xs">
              <div className="truncate">{user?.email}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {roles.map((r) => (
                  <span key={r} className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-primary">
                    {r.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={signOut} className="text-destructive">
              <LogOut className="mr-2 h-4 w-4" /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

const CRUMB_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  contratos: "Contratos",
  repactuacao: "Repactuação de combustível",
  painel: "Painel",
  faturamento: "Faturamento",
  executivo: "Visão executiva",
  andamento: "Em andamento",
  receita: "Receita por contrato",
  medicoes: "Medições",
  sla: "SLA",
  regras: "Regras",
  admin: "Usuários",
};

const QUICK_NAV: { to: string; label: string }[] = [
  { to: "/contratos", label: "Contratos" },
  { to: "/sla", label: "SLA" },
];

function buildCrumbs(pathname: string) {
  const segs = pathname.split("/").filter(Boolean);
  const crumbs: { label: string; to: string }[] = [];
  let acc = "";
  segs.forEach((seg, i) => {
    acc += "/" + seg;
    const prev = segs[i - 1];
    const label =
      CRUMB_LABELS[seg] ??
      (prev && CRUMB_LABELS[prev] ? "Detalhe" : seg);
    crumbs.push({ label, to: acc });
  });
  return crumbs;
}

function TopBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const title = getPageTitle(pathname);
  const crumbs = buildCrumbs(pathname);
  return (
    <header className="sticky top-0 z-20 flex h-14 print:hidden items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:gap-3 sm:px-4">
      {/* Touch target 44x44 garantido em mobile via media query global */}
      <SidebarTrigger className="-ml-1 h-10 w-10 sm:h-9 sm:w-9" />
      <div className="hidden h-5 w-px bg-border sm:block" />
      <div className="flex min-w-0 flex-1 flex-col leading-tight">
        {/* Breadcrumbs ocupam linha extra em mobile; ocultos abaixo de 360px reais */}
        <nav aria-label="breadcrumb" className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
          <Link to="/dashboard" className="font-medium uppercase tracking-widest hover:text-foreground">
            Norauto
          </Link>
          {crumbs.map((c, i) => (
            <span key={c.to} className="flex items-center gap-1">
              <span className="text-muted-foreground/50">/</span>
              {i === crumbs.length - 1 ? (
                <span className="text-foreground/80">{c.label}</span>
              ) : (
                <Link to={c.to} className="hover:text-foreground">
                  {c.label}
                </Link>
              )}
            </span>
          ))}
        </nav>
        {/* Título fluido: 16px em 380px → 18px em desktop, sem degraus */}
        <h1 className="truncate font-display text-base leading-tight text-foreground sm:text-lg">{title}</h1>
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
        className="hidden items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted sm:flex"
        aria-label="Busca global (Ctrl+K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Buscar…</span>
        <kbd className="ml-2 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
      </button>
      <nav className="hidden items-center gap-1 md:flex">
        {QUICK_NAV.map((n) => {
          const active = pathname === n.to || pathname.startsWith(n.to + "/");
          return (
            <Link
              key={n.to}
              to={n.to}
              className={
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors " +
                (active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground")
              }
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
      <FilialSwitcher />
      <NotificationCenter />
    </header>

  );
}

function GuardaModulo({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles, rolesLoading } = useAuth();
  // Motorista não usa o painel administrativo: vai para a área simples dele.
  if (!rolesLoading && roles.length > 0 && roles.every((r) => r === "motorista")) return <Navigate to="/motorista" />;
  const { pode, ready } = usePermissoes();
  const modulo = moduloDoCaminho(pathname);
  if (!modulo || !ready || pode(modulo, "ver")) return <>{children}</>;
  // Sem permissão: leva para o primeiro módulo liberado do perfil.
  const destino = MODULOS.find((m) => m.path !== pathname && pode(m.key, "ver"))?.path;
  if (destino) return <Navigate to={destino} replace />;
  return (
    <div className="p-8">
      <h1 className="font-display text-2xl font-semibold">Acesso não liberado</h1>
      <p className="mt-2 text-sm text-muted-foreground">Seu perfil não tem permissão para este módulo. Peça a liberação ao administrador.</p>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <SidebarInset className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main className="flex-1 overflow-x-hidden"><GuardaModulo>{children}</GuardaModulo></main>
        </SidebarInset>
        <CommandPalette />
      </div>
    </SidebarProvider>
  );
}
