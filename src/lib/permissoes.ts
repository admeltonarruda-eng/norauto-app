// Regras de permissão por módulo (browser-safe). Espelha public.tem_permissao.
export type Acao = "ver" | "editar" | "excluir" | "aprovar";
export const ACOES: { key: Acao; label: string }[] = [
  { key: "ver", label: "Ver" },
  { key: "editar", label: "Incluir/editar" },
  { key: "excluir", label: "Excluir" },
  { key: "aprovar", label: "Aprovar/executar" },
];

export const MODULOS: { key: string; label: string; path: string }[] = [
  { key: "dashboard", label: "Painéis", path: "/dashboard" },
  { key: "contratos_painel", label: "Painel de contratos", path: "/contratos/painel" },
  { key: "medicoes_lote", label: "Importar BMs em lote", path: "/medicoes/importar-lote" },
  { key: "medicoes_emails", label: "E-mails enviados", path: "/medicoes/emails" },
  { key: "medicoes", label: "Medições", path: "/medicoes" },
  { key: "contratos", label: "Contratos", path: "/contratos" },
  { key: "faturamento", label: "Faturamento", path: "/faturamento" },
  { key: "orcamento", label: "Orçamento (BP)", path: "/orcamento" },
  { key: "financeiro", label: "Financeiro (fluxo de caixa)", path: "/financeiro" },
  { key: "financiamento", label: "Financiamento da frota", path: "/financiamento" },
  { key: "controladoria_mobilizacao", label: "Controladoria — Mobilização", path: "/controladoria/mobilizacao" },
  { key: "controladoria_mensal", label: "Controladoria — Custo mensal", path: "/controladoria/mensal" },
  { key: "controladoria_dre", label: "Controladoria — DRE por contrato", path: "/controladoria/dre" },
  { key: "controladoria_sgq", label: "Controladoria — SGQ ISO 9001", path: "/controladoria/sgq" },
  { key: "folha", label: "Folha por tomador (RH)", path: "/folha" },
  { key: "gestao_frota", label: "Gestão da frota", path: "/gestao-frota" },
  { key: "pneus", label: "Gestão de pneus", path: "/pneus" },
  { key: "abastecimento", label: "Abastecimento", path: "/abastecimento" },
  { key: "frota", label: "Frota e vida útil de peças", path: "/frota" },
  { key: "manutencao_duplicidades", label: "Manutenção — O.S. repetidas (ver=comparar, editar=não é repetida, excluir=cancelar, aprovar=desfazer)", path: "/manutencao/duplicidades" },
  { key: "manutencao", label: "Manutenção da frota", path: "/manutencao" },
  { key: "oficina", label: "Portal da Oficina (execução por atribuição; gestão valida)", path: "/oficina" },
  { key: "relatorios", label: "Relatórios executivos", path: "/relatorios" },
  { key: "sla", label: "SLA / Avaliação", path: "/sla" },
  { key: "auditoria", label: "Auditoria", path: "/auditoria" },
  { key: "sgg", label: "SGG", path: "/sgg" },
  { key: "epi", label: "EPI e uniformes", path: "/epi" },
  { key: "escalas", label: "Escalas de motoristas", path: "/escalas" },
  { key: "assistente", label: "Assistente IA", path: "/assistente" },
  { key: "regras", label: "Regras de medição", path: "/regras" },
  { key: "filiais", label: "Matriz e filiais", path: "/filiais" },
  { key: "admin", label: "Usuários e permissões", path: "/admin" },
];

/** Módulo dono de um caminho (o caminho mais específico vence). */
export function moduloDoCaminho(path: string): string | null {
  let best: { key: string; len: number } | null = null;
  for (const m of MODULOS) {
    if ((path === m.path || path.startsWith(m.path + "/")) && (!best || m.path.length > best.len)) best = { key: m.key, len: m.path.length };
  }
  if (!best && ["/executivo", "/receita", "/por-filial"].some((p) => path.startsWith(p))) return "dashboard";
  if (!best && ["/painel-manutencao", "/custos-manutencao"].some((p) => path.startsWith(p))) return "manutencao";
  return best?.key ?? null;
}

export type FlagRow = { modulo: string; ver: boolean | null; editar: boolean | null; excluir: boolean | null; aprovar: boolean | null };

/** Admin sempre pode; exceção do usuário (não nula) vence; senão qualquer perfil do usuário que libere. */
export function podeFazer(isAdmin: boolean, perfis: FlagRow[], excecoes: FlagRow[], modulo: string, acao: Acao): boolean {
  if (isAdmin) return true;
  const ex = excecoes.find((e) => e.modulo === modulo)?.[acao];
  if (ex !== null && ex !== undefined) return ex;
  return perfis.some((p) => p.modulo === modulo && p[acao] === true);
}
