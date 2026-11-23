/** Catálogo dos indicadores do painel executivo: fórmula, fonte, meta e responsável (documento "setores e fases", item 6).
 * Só descreve; não calcula nem muda nenhum valor. Responsável "A definir" até a Norauto indicar o dono. */
export type KpiCatalogo = { kpi: string; formula: string; fonte: string; meta: string; frequencia: string; responsavel: string };
export const KPI_CATALOGO: KpiCatalogo[] = [
  { kpi: 'Carteira ativa', formula: 'Contratos com status ativo e frentes de faturamento ativas', fonte: 'Contratos · frentes de faturamento', meta: 'Sem meta definida', frequencia: 'Diária', responsavel: 'A definir' },
  { kpi: 'Faturamento mensal previsto', formula: 'Soma do valor mensal de referência das frentes ativas', fonte: 'Frentes de faturamento', meta: 'Sem meta definida', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'Aprovado (líquido)', formula: 'Valor líquido das medições aprovadas no período', fonte: 'Medições', meta: 'Sem meta definida', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'Glosa + SLA', formula: '(glosa + desconto de SLA aprovados) ÷ bruto aprovado', fonte: 'Medições', meta: 'Sem meta definida', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'A receber', formula: 'Ciclos com NF emitida ainda não pagos', fonte: 'Ciclos de faturamento', meta: 'Sem meta definida', frequencia: 'Diária', responsavel: 'A definir' },
  { kpi: 'Receita em renovação', formula: 'Valor mensal dos contratos que vencem em até 6 meses', fonte: 'Contratos · frentes', meta: 'Sem meta definida', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'BMs entregues ao cliente', formula: 'Ciclos do mês com envio registrado (robô, manual ou data no ciclo) ÷ ciclos do mês', fonte: 'Ciclos de faturamento · envios de medição', meta: '100% no mês', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'Disponibilidade da frota', formula: 'Dias disponíveis ÷ dias do período', fonte: 'Manutenção', meta: '95% (meta editável da manutenção)', frequencia: 'Mensal', responsavel: 'A definir' },
  { kpi: 'Preventivas no prazo', formula: 'Preventivas concluídas no prazo ÷ total', fonte: 'Manutenção', meta: '80% (meta editável da manutenção)', frequencia: 'Mensal', responsavel: 'A definir' },
];
