import type { ComponentType } from "react";
import { Award, BookOpen, BadgeDollarSign, BarChart3, Bot, Brain, Building2, CalendarClock, CalendarRange, CircleDot, Cog, FileText, FolderUp, Fuel, Gauge, GraduationCap, Radio, HardHat, KanbanSquare, Landmark, LayoutDashboard, LifeBuoy, ListChecks, ListOrdered, MailCheck, Receipt, SearchCheck, Settings2, ShieldCheck, FileUp, SlidersHorizontal, FlaskConical, Shirt, Sparkles, TrendingUp, Truck, Users, Wrench } from "lucide-react";
import type { AppRole } from "@/hooks/use-auth";

/** Menu por setor: só apresentação — os endereços das telas não mudam. */
export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  roles?: AppRole[];
  /** Outras telas (abas) que também acendem este item. */
  also?: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: "Visão geral",
    items: [
      { to: "/minhas-tarefas", label: "Minhas tarefas", icon: ListChecks },
      { to: "/dashboard", label: "Painéis", icon: LayoutDashboard, also: ["/executivo", "/receita", "/por-filial"] },
      { to: "/relatorios", label: "Relatórios executivos", icon: BarChart3, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/assistente", label: "Nora (atendente IA)", icon: Brain },
      { to: "/guia", label: "Guia do sistema", icon: BookOpen },
    ],
  },
  {
    label: "Contratos e faturamento",
    items: [
      { to: "/contratos", label: "Contratos", icon: FileText },
      { to: "/contratos/painel", label: "Painel de contratos", icon: Gauge },
      { to: "/medicoes/itens-qqp", label: "Itens QQP", icon: ListOrdered, roles: ["admin", "gestor", "fiscal", "gerente_geral"] },
      { to: "/contratos/repactuacao", label: "Repactuação de combustível", icon: Fuel },
      { to: "/contratos/faturamento-mensal", label: "Faturamento por contrato", icon: CalendarRange },
      { to: "/faturamento", label: "Faturamento", icon: Receipt },
      { to: "/orcamento", label: "Orçamento (BP)", icon: TrendingUp },
    ],
  },
  {
    label: "Medições",
    items: [
      { to: "/medicoes/processo", label: "Nova medição guiada", icon: ListChecks },
      { to: "/medicoes", label: "Acompanhamento", icon: KanbanSquare, also: ["/medicoes/andamento"] },
      { to: "/medicoes/automacao", label: "Medições automáticas", icon: Bot },
      { to: "/medicoes/nada-consta", label: "Declarações de nada consta", icon: MailCheck },
      { to: "/regras", label: "Regras de Medição", icon: Settings2, roles: ["admin", "gestor"] },
    ],
  },
  {
    label: "Boletins de medição (BM)",
    items: [
      { to: "/medicoes/importar-lote", label: "Importar BMs em lote", icon: FolderUp, roles: ["admin", "gestor", "fiscal"] },
      { to: "/medicoes/painel-lotes", label: "Evolução dos lotes", icon: TrendingUp, roles: ["admin", "gestor", "fiscal", "gerente_geral"] },
      { to: "/medicoes/painel-bmm", label: "Painel BMM", icon: TrendingUp, roles: ["admin", "gestor", "fiscal", "gerente_geral"] },
      { to: "/medicoes/conferencia-ia", label: "Conferência de BM (IA)", icon: Sparkles },
      { to: "/medicoes/padrao-bm", label: "Padrão de BM", icon: FileText, roles: ["admin", "gerente_geral", "gestor", "fiscal"] },
      { to: "/medicoes/entregues", label: "BMs entregues ao cliente", icon: MailCheck },
      { to: "/medicoes/emails", label: "E-mails enviados", icon: MailCheck, roles: ["admin", "gestor", "gerente_geral"] },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { to: "/financeiro", label: "Fluxo de caixa", icon: Landmark },
      { to: "/financeiro/modo-furacao", label: "Modo Furacão", icon: Gauge, also: ["/financeiro/simulador"] },
      { to: "/financiamento", label: "Financiamento", icon: BadgeDollarSign },
    ],
  },
  {
    label: "Controladoria",
    items: [
      { to: "/controladoria/mobilizacao", label: "Mobilização contratual — NRT e LOG", icon: Building2 },
      { to: "/controladoria/mensal", label: "Custo mensal por contrato — NRT e LOG", icon: Receipt },
      { to: "/controladoria/dre", label: "DRE 2026 — Contrato", icon: BarChart3 },
      { to: "/controladoria/sgq", label: "SGQ — Documentação ISO 9001", icon: ShieldCheck },
    ],
  },
  {
    label: "Frota e manutenção",
    items: [
      { to: "/painel-manutencao", label: "Painel de manutenção", icon: BarChart3, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/custos-manutencao", label: "Custos por contrato", icon: Receipt, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/lucro-veiculos", label: "Lucro × custo por veículo", icon: BarChart3, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/gestao-frota", label: "Gestão da frota", icon: Truck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/manutencao", label: "Manutenção da frota", icon: Cog, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/oficina", label: "Portal da Oficina", icon: Wrench, roles: ["admin", "gestor", "gerente_geral", "fornecedor"] },
      { to: "/frota", label: "Frota e vida útil de peças", icon: Wrench, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/pneus", label: "Gestão de pneus", icon: CircleDot, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/manutencao/robos", label: "Robôs", icon: Bot, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/integracoes/bluefleet", label: "Integração Blue Fleet", icon: Bot, roles: ["admin", "gerente_geral"] },
      { to: "/abastecimento", label: "Abastecimento", icon: Fuel, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Revisão de Preço por Litro",
    items: [
      { to: "/revisao-preco", label: "Painel de indicadores", icon: LayoutDashboard, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/lancamento", label: "Lançamento de abastecimento", icon: Fuel, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/importacao", label: "Importação de abastecimentos", icon: FileUp, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/fila", label: "Fila de revisão", icon: ListChecks, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/cadastros/veiculos", label: "Cadastro de veículos", icon: Truck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/fichas", label: "Ficha técnica (tanque e consumo)", icon: Truck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/cadastros/motoristas", label: "Cadastro de motoristas", icon: Users, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/cadastros/postos", label: "Cadastro de postos", icon: Building2, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/cadastros/contratos", label: "Contratos de preço", icon: Receipt, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/regras", label: "Regras e limites", icon: Settings2, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/calibracao", label: "Calibração", icon: SlidersHorizontal, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/regressao", label: "Suíte de regressão", icon: FlaskConical, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/revisao-preco/auditoria", label: "Auditoria", icon: ShieldCheck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Operações / Logística",
    items: [
      { to: "/operacoes/telemetria", label: "Gestão de telemetria", icon: Radio, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/operacoes/veiculos-disponiveis", label: "Frota disponível (locação, manutenção, venda)", icon: Truck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/operacoes/ociosidade", label: "Ociosidade e potencial de receita", icon: Gauge, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Pessoas e segurança",
    items: [
      { to: "/folha", label: "Folha por tomador", icon: Users },
      { to: "/folha/ponto", label: "RH/DP · Ponto e ajustes", icon: CalendarClock },
      { to: "/folha/justificativas", label: "Justificativas de ponto", icon: CalendarClock, roles: ["admin", "gestor", "analista", "gerente_geral"] },
      { to: "/colaborador", label: "Portal do colaborador", icon: FileText },
      { to: "/escalas", label: "Escalas de motoristas", icon: CalendarClock, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/epi", label: "EPI e uniformes", icon: Shirt, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/rh-academy", label: "RH Academy", icon: GraduationCap, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/sgg", label: "SGG — Segurança e auditorias", icon: HardHat, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
    ],
  },
  {
    label: "Qualidade e controle",
    items: [
      { to: "/sla", label: "SLA / Avaliação", icon: Award },
      { to: "/inconsistencias", label: "Inconsistências", icon: SearchCheck, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/auditoria", label: "Auditoria", icon: ShieldCheck },
      { to: "/auditoria/linha-do-tempo", label: "Linha do tempo de auditoria", icon: ShieldCheck, roles: ["admin", "gestor", "gerente_geral", "ti"] },
    ],
  },
  {
    label: "Atendimento",
    items: [
      { to: "/chamados", label: "Chamados", icon: LifeBuoy, roles: ["admin", "gestor", "fiscal", "analista", "gerente_geral"] },
      { to: "/melhorias", label: "Chamados de melhoria", icon: Sparkles },
      { to: "/manutencao/satisfacao", label: "Satisfação dos clientes", icon: Award, roles: ["admin", "gerente_geral", "gestor"] },
      { to: "/manutencao/avisos-clientes", label: "Avisos aos clientes", icon: MailCheck, roles: ["admin", "gerente_geral"] },
    ],
  },
  {
    label: "Administração",
    items: [
      { to: "/filiais", label: "Matriz e filiais", icon: Building2, roles: ["admin"] },
      { to: "/admin", label: "Usuários", icon: Users, roles: ["admin"] },
      { to: "/automacoes", label: "Saúde das automações", icon: SearchCheck, roles: ["admin", "gestor", "gerente_geral"] },
      { to: "/erros-sistema", label: "Erros do sistema", icon: ShieldCheck, roles: ["admin"] },
      { to: "/versoes", label: "Versões do sistema", icon: FileText },
    ],
  },
];

/** Item do menu mais específico para o endereço atual (e o setor dele). */
export function itemAtivo(pathname: string): { grupo: NavGroup; item: NavItem; caminho: string } | null {
  let melhor: { grupo: NavGroup; item: NavItem; caminho: string } | null = null;
  for (const grupo of NAV) for (const item of grupo.items) for (const p of [item.to, ...(item.also ?? [])]) {
    if ((pathname === p || pathname.startsWith(p + "/")) && (!melhor || p.length > melhor.caminho.length)) melhor = { grupo, item, caminho: p };
  }
  return melhor;
}
