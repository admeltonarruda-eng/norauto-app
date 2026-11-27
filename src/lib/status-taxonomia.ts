/**
 * Taxonomia única de status (camada de tradução valor técnico → rótulo exibido).
 * Browser-safe e sem dependências de UI. Os valores gravados no banco NÃO mudam:
 * cada domínio só traduz seu valor técnico para um estado oficial.
 */
export type TomStatus = "sucesso" | "atencao" | "perigo" | "info" | "neutro" | "pausa" | "andamento";
export type Familia = "fluxo" | "aprovacao" | "prazo" | "execucao" | "importacao";
export type EstadoOficial = { rotulo: string; tom: TomStatus; familia: Familia; descricao: string };

/** Lista fechada de estados oficiais. Mesmo estado = mesmo rótulo, cor e ícone em todo o sistema. */
export const ESTADOS = {
  // Fluxo de trabalho (O.S., chamados, melhorias, ações)
  rascunho: { rotulo: "Rascunho", tom: "neutro", familia: "fluxo", descricao: "Registro iniciado, ainda não enviado." },
  planejado: { rotulo: "Planejado", tom: "info", familia: "fluxo", descricao: "Agendado para uma data futura." },
  aberto: { rotulo: "Aberto", tom: "info", familia: "fluxo", descricao: "Registrado e aguardando início do trabalho." },
  em_analise: { rotulo: "Em análise", tom: "info", familia: "fluxo", descricao: "Sendo avaliado antes de seguir." },
  em_andamento: { rotulo: "Em andamento", tom: "andamento", familia: "fluxo", descricao: "Trabalho em execução por uma pessoa ou equipe." },
  concluido: { rotulo: "Concluído", tom: "sucesso", familia: "fluxo", descricao: "Trabalho terminado." },
  cancelado: { rotulo: "Cancelado", tom: "pausa", familia: "fluxo", descricao: "Interrompido sem conclusão; fica no histórico." },
  recusado: { rotulo: "Recusado", tom: "perigo", familia: "fluxo", descricao: "Pedido negado na avaliação." },
  // Aprovação
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", tom: "pausa", familia: "aprovacao", descricao: "Depende da decisão de quem aprova." },
  aprovado: { rotulo: "Aprovado", tom: "sucesso", familia: "aprovacao", descricao: "Aprovado por quem tem a alçada." },
  reprovado: { rotulo: "Reprovado", tom: "perigo", familia: "aprovacao", descricao: "Devolvido por quem aprova." },
  liberado_envio: { rotulo: "Liberado para envio", tom: "sucesso", familia: "aprovacao", descricao: "Autorizado a ser enviado ao cliente." },
  enviado: { rotulo: "Enviado pelo fornecedor", tom: "info", familia: "aprovacao", descricao: "Recebido do fornecedor; aguarda conferência." },
  em_validacao_fiscal: { rotulo: "Em validação fiscal", tom: "andamento", familia: "aprovacao", descricao: "Fiscal conferindo quantidades e valores." },
  em_rateio: { rotulo: "Em rateio", tom: "andamento", familia: "aprovacao", descricao: "Analista apropriando valores aos centros de custo." },
  validado: { rotulo: "Validado", tom: "sucesso", familia: "aprovacao", descricao: "Conferido e aceito." },
  // Pagamento e conciliação (financiamento, folha)
  pendente: { rotulo: "Pendente", tom: "neutro", familia: "prazo", descricao: "Ainda sem registro ou comprovação." },
  recebido: { rotulo: "Recebido", tom: "info", familia: "prazo", descricao: "Documento recebido; falta conferir." },
  pago: { rotulo: "Pago", tom: "sucesso", familia: "prazo", descricao: "Pagamento confirmado." },
  pago_parcial: { rotulo: "Parcialmente pago", tom: "atencao", familia: "prazo", descricao: "Pago abaixo do valor devido." },
  quitado: { rotulo: "Quitado", tom: "sucesso", familia: "prazo", descricao: "Todas as parcelas pagas." },
  renegociado: { rotulo: "Renegociado", tom: "info", familia: "prazo", descricao: "Condições alteradas por acordo." },
  inadimplente: { rotulo: "Inadimplente", tom: "perigo", familia: "prazo", descricao: "Parcelas vencidas sem pagamento." },
  em_carencia: { rotulo: "Em carência", tom: "andamento", familia: "prazo", descricao: "Período sem amortização do principal." },
  em_amortizacao: { rotulo: "Em amortização", tom: "andamento", familia: "prazo", descricao: "Parcelas reduzindo o saldo devedor." },
  conciliado: { rotulo: "Conciliado", tom: "sucesso", familia: "prazo", descricao: "Pagamento bate com o previsto." },
  conciliado_ajuste: { rotulo: "Conciliado com ajuste", tom: "info", familia: "prazo", descricao: "Bate após um ajuste justificado." },
  divergente: { rotulo: "Divergente", tom: "perigo", familia: "prazo", descricao: "Valores não batem; conferir." },
  // Prazo e validade (documentos, treinamentos, planos)
  em_dia: { rotulo: "Em dia", tom: "sucesso", familia: "prazo", descricao: "Dentro do prazo ou da validade." },
  a_vencer: { rotulo: "A vencer", tom: "atencao", familia: "prazo", descricao: "Perto do vencimento; agir em breve." },
  vencido: { rotulo: "Vencido", tom: "perigo", familia: "prazo", descricao: "Prazo ou validade ultrapassados." },
  faltando: { rotulo: "Faltando", tom: "perigo", familia: "prazo", descricao: "Exigido e ainda não apresentado." },
  nao_realizado: { rotulo: "Não realizado", tom: "perigo", familia: "prazo", descricao: "Exigido e nunca feito." },
  sem_validade: { rotulo: "Sem validade", tom: "neutro", familia: "prazo", descricao: "Não tem data de vencimento." },
  dispensado: { rotulo: "Dispensado", tom: "neutro", familia: "prazo", descricao: "Exigência dispensada por quem tem alçada." },
  // Execução automática (robôs, sincronizações)
  executando: { rotulo: "Em execução", tom: "andamento", familia: "execucao", descricao: "Rotina automática rodando agora." },
  sucesso: { rotulo: "Concluído", tom: "sucesso", familia: "execucao", descricao: "Última execução terminou sem erro." },
  parcial: { rotulo: "Parcial", tom: "atencao", familia: "execucao", descricao: "Terminou, mas parte não foi processada." },
  erro: { rotulo: "Erro", tom: "perigo", familia: "execucao", descricao: "Falhou; ver motivo." },
  atrasado: { rotulo: "Atrasado", tom: "perigo", familia: "execucao", descricao: "Não rodou no horário esperado." },
  ignorado: { rotulo: "Ignorado", tom: "neutro", familia: "execucao", descricao: "Pulado por não haver novidade." },
  nunca: { rotulo: "Nunca executado", tom: "neutro", familia: "execucao", descricao: "Ainda não rodou nenhuma vez." },
  // Importação
  aguardando_revisao: { rotulo: "Aguardando revisão", tom: "atencao", familia: "importacao", descricao: "Arquivo lido; falta conferir e confirmar." },
  confirmado: { rotulo: "Confirmado", tom: "sucesso", familia: "importacao", descricao: "Conferido e gravado." },
  descartado: { rotulo: "Descartado", tom: "pausa", familia: "importacao", descricao: "Importação abandonada; nada foi gravado." },
} as const satisfies Record<string, EstadoOficial>;
export type EstadoId = keyof typeof ESTADOS;

/** Mapa de migração por domínio: valor técnico (como está no banco/código) → estado oficial. */
export const MAPA: Record<string, Record<string, EstadoId>> = {
  os: { aberta: "aberto", abertas: "aberto", em_execucao: "em_andamento", concluida: "concluido", cancelada: "cancelado" },
  oficina: { designado: "aberto", em_execucao: "em_andamento", aguardando_validacao: "aguardando_aprovacao", ajustes: "reprovado", validado: "validado", cancelado: "cancelado" },
  melhoria: { rascunho: "rascunho", em_analise: "em_analise", aguardando_aprovacao: "aguardando_aprovacao", em_execucao: "em_andamento", concluido: "concluido", recusado: "recusado", cancelado: "cancelado" },
  acao_sgg: { aberta: "aberto", aberto: "aberto", em_andamento: "em_andamento", concluida: "concluido", concluido: "concluido", cancelada: "cancelado" },
  robo: { ok: "sucesso", parcial: "parcial", erro: "erro", atrasado: "atrasado", rodando: "executando", nunca: "nunca" },
  sincronizacao: { ok: "sucesso", erro: "erro", rodando: "executando", ignorado: "ignorado" },
  documento: { ok: "em_dia", a_vencer: "a_vencer", vencido: "vencido", faltando: "faltando", sem_validade: "sem_validade" },
  treinamento: { em_dia: "em_dia", a_vencer: "a_vencer", vencido: "vencido", nao_realizado: "nao_realizado", dispensado: "dispensado" },
  plano_manutencao: { em_dia: "em_dia", proximo: "a_vencer", vencido: "vencido", concluido: "concluido" },
  importacao: { lido: "aguardando_revisao", confirmado: "confirmado", erro: "erro", descartado: "descartado" },
  turma: { planejada: "planejado", realizada: "concluido", cancelada: "cancelado" },
  envio_bm: { aprovado: "liberado_envio" },
  medicao: { rascunho: "rascunho", enviado_fornecedor: "enviado", em_validacao_fiscal: "em_validacao_fiscal", em_rateio_analista: "em_rateio", aprovacao_gestor: "aguardando_aprovacao", aprovado: "aprovado", rejeitado: "reprovado" },
  financiamento: { em_carencia: "em_carencia", em_amortizacao: "em_amortizacao", quitado: "quitado", renegociado: "renegociado", inadimplente: "inadimplente" },
  parcela: { a_vencer: "a_vencer", paga: "pago", vencida: "vencido", parcial: "pago_parcial", renegociada: "renegociado", a_confirmar: "pendente" },
  conciliacao: { conciliado: "conciliado", ajuste: "conciliado_ajuste", divergente: "divergente", pendente: "pendente" },
  troca_epi: { vencida: "vencido", trocar: "a_vencer", proxima: "a_vencer" },
  assinatura_epi: { assinada: "concluido", papel: "concluido", aguardando: "aguardando_aprovacao", pendente: "faltando" },
  comprovante: { pendente: "pendente", recebido: "recebido", validado: "validado", divergente: "divergente", sem: "faltando" },
};
export type Dominio = keyof typeof MAPA;

/** Traduz um valor técnico. Valor fora do mapa: rótulo legível derivado do valor, tom neutro (nunca some). */
export function traduzirStatus(dominio: string, valor: string | null | undefined): EstadoOficial & { id: EstadoId | null } {
  if (valor == null || valor === "") return { id: null, rotulo: "—", tom: "neutro", familia: "fluxo", descricao: "Sem status informado." };
  const id = MAPA[dominio]?.[valor] ?? (valor in ESTADOS ? (valor as EstadoId) : null);
  if (id) return { id, ...ESTADOS[id] };
  const legivel = valor.replace(/_/g, " ");
  return { id: null, rotulo: legivel.charAt(0).toUpperCase() + legivel.slice(1), tom: "neutro", familia: "fluxo", descricao: "Status sem tradução oficial." };
}

/** Rótulos de um domínio no formato antigo `Record<valor, rótulo>` (compatível com constantes existentes). */
export function rotulosDe(dominio: Dominio): Record<string, string> {
  return Object.fromEntries(Object.keys(MAPA[dominio] ?? {}).map((v) => [v, traduzirStatus(dominio, v).rotulo]));
}

/** Dicionário oficial de termos: termo → sinônimos que não devem aparecer na interface. */
export const DICIONARIO: Record<string, string[]> = {
  "Em andamento": ["Em execução (para trabalho humano)", "Rodando", "Em curso"],
  "Em execução": ["Rodando", "Processando (para robôs)"],
  "Aberto": ["Em aberto", "Novo (como status)"],
  "Concluído": ["Concluída", "Finalizado", "Feito", "Ok"],
  "Cancelado": ["Cancelada", "Anulado"],
  "Aguardando aprovação": ["Pendente de aprovação", "Em aprovação"],
  "A vencer": ["Vence em 30 dias", "Próximo", "Próxima", "Vencendo"],
  "Reprovado": ["Rejeitado", "Rejeitada"],
  "Vencido": ["Vencida", "Expirado", "Fora da validade"],
  "Excluir": ["Apagar", "Deletar"],
  "Salvar": ["Gravar"],
};

/** Verbos de ação oficiais (sempre no infinitivo). */
export const VERBOS = {
  salvar: "Salvar", excluir: "Excluir", remover: "Remover", novo: "Novo", adicionar: "Adicionar", criar: "Criar",
  editar: "Editar", enviar: "Enviar", aprovar: "Aprovar", reprovar: "Reprovar", cancelar: "Cancelar", reabrir: "Reabrir",
  importar: "Importar", exportar: "Exportar", confirmar: "Confirmar", descartar: "Descartar", filtrar: "Filtrar", limpar: "Limpar",
} as const;
