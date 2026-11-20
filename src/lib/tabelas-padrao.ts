/** Contrato único das tabelas (browser-safe). Ordenação padrão por criticidade do processo, por módulo:
 *  o que exige ação primeiro (atrasado/vencido/maior prioridade), depois prazo mais próximo, depois o mais recente. */
export const ORDEM_CRITICIDADE: Record<string, string> = {
  chamados: "Prioridade (maior primeiro) → prazo de solução mais próximo",
  medicoes: "Status mais atrasado no fluxo → competência mais antiga",
  financeiro: "Vencimento mais próximo/vencido → maior valor",
  frota: "Pendência/alerta primeiro → km ou data mais recente",
  manutencao: "O.S. atrasada → prioridade → abertura mais antiga",
  abastecimento: "Inconsistência/suspeito primeiro → data mais recente",
  sgg: "Vencido → vencendo em 30 dias → nome",
  epi: "Troca vencida → troca prevista mais próxima → colaborador",
  folha: "Pendência primeiro → competência mais recente",
  contratos: "Vencimento mais próximo → cliente",
  admin: "Mais recente primeiro",
};
/** Máximo de colunas visíveis na tabela; o excedente vai para o painel de detalhe. */
export const MAX_COLUNAS = 7;
/** Separa colunas visíveis e de detalhe: colunas marcadas `detalhe` e as que passam do limite vão para o painel. */
export function dividirColunas<C extends { detalhe?: boolean }>(cols: readonly C[], max = MAX_COLUNAS): { visiveis: C[]; detalhe: C[] } {
  const base = cols.filter((c) => !c.detalhe);
  return { visiveis: base.slice(0, max), detalhe: [...base.slice(max), ...cols.filter((c) => c.detalhe)] };
}
