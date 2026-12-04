import { VersaoSistema } from "@/components/VersaoSistema";
import { definirGeradorRelatorio } from "@/lib/relatorio-contexto";
import { CarregarCadastroRh } from "@/components/ColaboradorNome";
import { RoboTelemetria } from "@/components/robo/Telemetria";
import { RoboNomes } from "@/components/sgg/VincularNomes";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AreaSegura } from "@/components/AreaSegura";
import { Link, Navigate, useRouterState } from "@tanstack/react-router";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, MessageSquarePlus, Star } from "lucide-react";
import { cn } from "@/lib/utils";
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
import { NAV, itemAtivo } from "@/components/navegacao";
import { useFavoritos, registrarRecente, trocarFavorito } from "@/lib/atalhos/atalhos";
import { FilialSwitcher } from "@/components/FilialSwitcher";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
import { CommandPalette } from "@/components/CommandPalette";
import { NoraFlutuante } from "@/components/nora/NoraFlutuante";
import { NotificationCenter } from "@/components/NotificationCenter";
import { AlternarTema } from "@/components/AlternarTema";
import { AoVivo } from "@/hooks/use-ao-vivo";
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
  "/oficina": "Portal da Oficina",
  "/painel-manutencao": "Painel de manutenção e custos",
  "/custos-manutencao": "Custos de manutenção por contrato",
  "/relatorios": "Relatórios executivos",
  "/gestao-frota": "Gestão da frota",
  "/pneus": "Gestão de pneus",
  "/abastecimento": "Gestão de abastecimento",
  "/regras": "Regras de Medição",
  "/admin": "Usuários",
  "/filiais": "Matriz e filiais",
  "/assistente": "Nora",
};

function getPageTitle(pathname: string): string {
  const match = Object.keys(TITLES)
    .sort((a, b) => b.length - a.length)
    .find((p) => pathname.startsWith(p));
  return match ? TITLES[match] : "Norauto Gestão";
}

function AppSidebar() {
  const { user, roles, signOut, isAnyRole } = useAuth();
  useEffect(() => { definirGeradorRelatorio(((user?.user_metadata as { full_name?: string } | undefined)?.full_name) || user?.email || null); }, [user]);
  const { state, isMobile, setOpenMobile } = useSidebar();
  const [filtroMenu, setFiltroMenu] = useState("");
  const { pode, ready: permReady } = usePermissoes();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Acende só o item mais específico (ex.: "Nova medição guiada" não acende "Acompanhamento").
  const ativo = itemAtivo(pathname);
  const favoritos = useFavoritos();
  useEffect(() => { if (ativo) registrarRecente(ativo.item.to); }, [ativo?.item.to]);
  const isActive = (to: string) => ativo?.item.to === to;
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const grupoAberto = (g: string) => abertos[g] ?? (ativo ? ativo.grupo.label === g : true);
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = norm(filtroMenu.trim());
  // No celular, fecha o menu ao escolher uma tela.
  useEffect(() => { if (isMobile) setOpenMobile(false); setFiltroMenu(""); }, [pathname, isMobile, setOpenMobile]);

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
              <div className="truncate text-2xs uppercase tracking-wider text-sidebar-foreground/60">Contratos · Frota · Operação</div>
            </div>
          )}
        </div>
        {!collapsed && (
          <div className="space-y-2 px-1 pb-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/60" aria-hidden />
              <input
                type="search"
                value={filtroMenu}
                onChange={(e) => setFiltroMenu(e.target.value)}
                placeholder="Buscar tela…"
                aria-label="Buscar tela no menu"
                className="h-10 w-full rounded-md border border-sidebar-border bg-sidebar-accent/40 pl-8 pr-2 text-sm text-sidebar-foreground placeholder:text-sidebar-foreground/50 focus:outline-none focus:ring-2 focus:ring-sidebar-ring md:h-9"
              />
            </div>
            {ativo && !termo && (
              <div className="truncate rounded-md bg-sidebar-primary/15 px-2 py-1.5 text-xs text-sidebar-foreground" aria-live="polite">
                <span className="text-sidebar-foreground/60">Você está em </span>
                <b>{ativo.item.label}</b>
                <span className="text-sidebar-foreground/60"> · {ativo.grupo.label}</span>
              </div>
            )}
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        {termo && NAV.every((g) => !g.items.some((i) => norm(i.label).includes(termo) || norm(g.label).includes(termo))) && (
          <p className="px-4 py-3 text-xs text-sidebar-foreground/60">Nenhuma tela encontrada. Use Ctrl+K para buscar contratos, placas e pessoas.</p>
        )}
        {NAV.map((group) => {
          const visible = group.items.filter((i) => {
            const m = moduloDoCaminho(i.to);
            if (m && permReady) return pode(m, "ver");
            return roles.length > 0 && (!i.roles || isAnyRole(i.roles));
          }).filter((i) => !termo || norm(i.label).includes(termo) || norm(group.label).includes(termo));
          if (visible.length === 0) return null;
          return (
            <Collapsible key={group.label} open={collapsed || !!termo || grupoAberto(group.label)} onOpenChange={(v) => setAbertos((m) => ({ ...m, [group.label]: v }))} asChild>
            <SidebarGroup>
              <SidebarGroupLabel asChild className="text-3xs font-semibold uppercase tracking-wider text-sidebar-foreground/60">
                <CollapsibleTrigger className="flex min-h-10 w-full items-center justify-between hover:text-sidebar-foreground md:min-h-0">
                  <span className={ativo?.grupo.label === group.label ? "text-sidebar-foreground" : ""}>{group.label}</span>
                  <ChevronDown className="h-3.5 w-3.5 transition-transform [[data-state=closed]_&]:-rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visible.map((it) => {
                    const Icon = it.icon;
                    const active = isActive(it.to);
                    return (
                      <SidebarMenuItem key={it.to}>
                        <SidebarMenuButton asChild isActive={active} tooltip={it.label} className={cn("h-10 md:h-8", active && "relative font-semibold before:absolute before:inset-y-1 before:left-0 before:w-1 before:rounded-full before:bg-sidebar-primary")}>
                          <Link to={it.to} aria-current={active ? "page" : undefined}>
                            <Icon className="h-4 w-4" />
                            <span>{it.label}</span>
                          </Link>
                        </SidebarMenuButton>
                        {!collapsed && (
                          <button type="button" onClick={() => trocarFavorito(it.to)}
                            aria-label={favoritos.includes(it.to) ? `Tirar ${it.label} dos favoritos` : `Marcar ${it.label} como favorito`}
                            className={cn("absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-sidebar-foreground/50 hover:text-sidebar-foreground md:h-6 md:w-6", favoritos.includes(it.to) ? "text-sidebar-primary" : "opacity-60 md:opacity-0 md:group-hover/menu-item:opacity-100 focus:opacity-100")}>
                            <Star className={cn("h-3.5 w-3.5", favoritos.includes(it.to) && "fill-current")} />
                          </button>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
            </Collapsible>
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
                    <div className="truncate text-3xs uppercase tracking-wider text-sidebar-foreground/60">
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
                  <span key={r} className="rounded bg-primary/10 px-1.5 py-0.5 text-3xs font-medium uppercase text-primary">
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
  diario: "Fluxo diário", dfc: "DFC mensal", pagar: "Contas a pagar", receber: "Contas a receber", endividamento: "Endividamento",
  conciliacao: "Conciliação", classificacao: "Classificação", configuracoes: "Configurações", importar: "Importar", simulador: "Simulador",
  colaboradores: "Colaboradores", conferencia: "Conferência", extratos: "Extratos", tomadores: "Tomadores", rubricas: "Rubricas",
  agenda: "Agenda", esteira: "Esteira", manuais: "Manuais", os: "Ordens de serviço", planos: "Planos", "qr-codes": "QR codes", reservas: "Reservas", reuso: "Reuso de orçamento", veiculos: "Veículos",
  acoes: "Plano de ação", auditorias: "Auditorias", checklists: "Checklists", documentos: "Documentos", treinamentos: "Treinamentos",
  custos: "Custos", estoque: "Estoque", fichas: "Fichas", historico: "Histórico", itens: "Itens", liberacao: "Liberação", uniformes: "Uniformes",
  acordo: "Acordo coletivo", anual: "Anual", diaria: "Diária", dimensionar: "Dimensionar", mensal: "Mensal", montar: "Montar", simular: "Simular",
  config: "Configuração", fila: "Fila", novo: "Novo", emissao: "Emissão oficial", "faturamento-mensal": "Faturamento por contrato",
};

function buildCrumbs(pathname: string) {
  // Norauto / Setor / Tela / (telas internas)
  const ativo = itemAtivo(pathname);
  const crumbs: { label: string; to: string | null }[] = [];
  if (!ativo) return crumbs;
  crumbs.push({ label: ativo.grupo.label, to: null });
  crumbs.push({ label: ativo.item.label, to: ativo.item.to });
  const resto = pathname.slice(ativo.caminho.length).split("/").filter(Boolean);
  let acc = ativo.caminho;
  resto.forEach((seg) => {
    acc += "/" + seg;
    const rotulo = CRUMB_LABELS[seg] ?? (/^[0-9a-f-]{16,}$/i.test(seg) || /^\d+$/.test(seg) ? "Detalhe" : seg.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()));
    crumbs.push({ label: rotulo, to: acc });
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
        <nav aria-label="breadcrumb" className="hidden items-center gap-1 text-2xs text-muted-foreground sm:flex">
          <Link to="/dashboard" className="font-medium uppercase tracking-widest hover:text-foreground">
            Norauto
          </Link>
          {crumbs.map((c, i) => (
            <span key={`${i}-${c.label}`} className="flex items-center gap-1">
              <span className="text-muted-foreground/50">/</span>
              {i === crumbs.length - 1 ? (
                <span aria-current="page" className="font-medium text-foreground/80">{c.label}</span>
              ) : !c.to ? (
                <span>{c.label}</span>
              ) : (
                <Link to={c.to} className="hover:text-foreground">
                  {c.label}
                </Link>
              )}
            </span>
          ))}
        </nav>
        {/* Título fluido: 16px em 380px → 18px em desktop, sem degraus */}
        <div className="flex flex-wrap items-center gap-2"><h1 className="truncate font-display text-base leading-tight text-foreground sm:text-lg">{title}</h1><VersaoSistema /></div>
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
        className="hidden items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted sm:flex"
        aria-label="Busca global (Ctrl+K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Buscar…</span>
        <kbd className="ml-2 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-3xs">⌘K</kbd>
      </button>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground hover:bg-muted sm:hidden"
        aria-label="Buscar"
      >
        <Search className="h-4 w-4" />
      </button>
      <div className="shrink-0"><SeletorEmpresa /></div>
      <FilialSwitcher />
      <AlternarTema />
      {pathname !== "/melhorias" && <Link to="/melhorias" search={{ tela: pathname, novo: true }} aria-label="Pedir melhoria ou relatar erro nesta tela" title="Pedir melhoria nesta tela" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted"><MessageSquarePlus className="h-5 w-5" /></Link>}
      <NotificationCenter />
    </header>

  );
}

/** Botão de aprovar/executar reconhecido pelo texto (só visual; o banco já valida a permissão). */
const TEXTO_APROVAR = /^\s*(aprovar|reprovar|executar|liberar|validar|homologar|autorizar|assinar como|decidir|enviar agora|rodar agora|sincronizar agora|avançar)/i;
function ehAcaoAprovar(el: Element) { return TEXTO_APROVAR.test(el.textContent ?? "") || el.hasAttribute("data-acao-aprovar"); }

function AvisoNegado({ nome, destino }: { nome: string; destino: string }) {
  useEffect(() => { toast.warning(`Seu perfil não tem acesso a ${nome}. Peça a liberação ao administrador.`, { id: "acesso-negado" }); }, [nome]);
  return <Navigate to={destino} replace />;
}

function AguardandoLiberacao() {
  const { user, signOut } = useAuth();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 p-8 text-center">
      <h1 className="text-xl font-semibold">Aguardando liberação</h1>
      <p className="text-sm text-muted-foreground">
        Seu acesso ({user?.email}) foi criado, mas ainda não tem perfil. O administrador precisa definir seu perfil e sua filial para liberar as telas do sistema.
      </p>
      <button type="button" onClick={() => signOut()} className="text-sm underline">Sair</button>
    </div>
  );
}

function GuardaModulo({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles, rolesLoading } = useAuth();
  const { pode, ready } = usePermissoes();
  // Motorista não usa o painel administrativo: vai para a área simples dele.
  if (!rolesLoading && roles.length > 0 && roles.every((r) => r === "motorista")) return <Navigate to="/motorista" />;
  // Usuário sem perfil: não vê nenhuma tela até o administrador liberar.
  if (!rolesLoading && roles.length === 0) return <AguardandoLiberacao />;
  const modulo = moduloDoCaminho(pathname);
  if (!modulo || !ready) return <>{children}</>;
  if (pode(modulo, "ver")) {
    // Só visual: esconde botões de incluir/editar/excluir que o perfil não pode usar (o banco já bloqueia).
    return (
      <div className="contents" data-sem-editar={pode(modulo, "editar") ? undefined : ""} data-sem-excluir={pode(modulo, "excluir") ? undefined : ""}
        data-sem-aprovar={pode(modulo, "aprovar") ? undefined : ""}
        onClickCapture={pode(modulo, "aprovar") ? undefined : (e) => {
          const botao = (e.target as HTMLElement).closest("button, a");
          if (botao && ehAcaoAprovar(botao)) {
            e.preventDefault(); e.stopPropagation();
            toast.warning("Seu perfil não pode aprovar ou executar nesta tela. Peça a liberação ao administrador.", { id: "aprovar-negado" });
          }
        }}>
        {!pode(modulo, "aprovar") && <MarcadorAprovar />}
        {children}
      </div>
    );
  }
  // Sem permissão: leva para o primeiro módulo liberado do perfil.
  const destino = MODULOS.find((m) => m.path !== pathname && pode(m.key, "ver"))?.path;
  const nome = MODULOS.find((m) => m.key === modulo)?.label ?? "este módulo";
  if (destino) return <AvisoNegado nome={nome} destino={destino} />;
  return (
    <div className="p-8">
      <h1 className="font-display text-2xl font-semibold">Acesso não liberado</h1>
      <p className="mt-2 text-sm text-muted-foreground">Seu perfil não tem permissão para este módulo. Peça a liberação ao administrador.</p>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <EmpresaProvider><SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <a href="#conteudo" className="pular-conteudo">Pular para o conteúdo</a>
        <AreaSegura area="menu"><AppSidebar /></AreaSegura>
        <AreaSegura area="robo-nomes"><RoboNomes /><CarregarCadastroRh /></AreaSegura>
        <AreaSegura area="robo-telemetria"><RoboTelemetria /></AreaSegura>
        <SidebarInset className="flex min-w-0 flex-1 flex-col">
          <AreaSegura area="barra-superior"><TopBar /></AreaSegura>
          <div id="conteudo" tabIndex={-1} className="flex-1 overflow-x-hidden outline-none"><AreaConteudo><GuardaModulo>{children}</GuardaModulo></AreaConteudo></div>
        </SidebarInset>
        <CommandPalette />
        <AoVivo />
        <AreaSegura area="nora-flutuante"><NoraFlutuante /></AreaSegura>
      </div>
    </SidebarProvider></EmpresaProvider>
  );
}

/** Marca visualmente (apagado) os botões de aprovar/executar quando o perfil não tem "aprovar". */
export function marcarBotoesAprovar(raiz: ParentNode) {
  raiz.querySelectorAll("[data-sem-aprovar] button, [data-sem-aprovar] a").forEach((b) => {
    b.classList.toggle("acao-aprovar-bloqueada", ehAcaoAprovar(b));
    if (ehAcaoAprovar(b)) b.setAttribute("title", "Seu perfil não pode aprovar ou executar nesta tela");
  });
}

function MarcadorAprovar() {
  useEffect(() => {
    let t = 0;
    const rodar = () => { window.clearTimeout(t); t = window.setTimeout(() => marcarBotoesAprovar(document), 150); };
    rodar();
    const obs = new MutationObserver(rodar);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { obs.disconnect(); window.clearTimeout(t); };
  }, []);
  return null;
}

function AreaConteudo({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return <AreaSegura area={moduloDoCaminho(pathname) ?? pathname} chave={pathname}>{children}</AreaSegura>;
}
