import type { ConfigCrud } from "./CrudRh";

const NIVEL = ["Baixo", "Médio", "Alto", "Crítico"];
const NOTA = ["1", "2", "3", "4", "5"];

export const CFG: Record<string, ConfigCrud> = {
  nr1: { tabela: "rh_nr1", nome: "NR-1 (riscos psicossociais / GRO)", tituloLabel: "Perigo identificado", status: ["aberto", "em tratamento", "controlado", "encerrado"], dataLabel: "Prazo", campos: [
    { key: "setor", label: "Setor / função", lista: true },
    { key: "categoria", label: "Categoria", tipo: "select", opcoes: ["Psicossocial", "Ergonômico", "Físico", "Químico", "Biológico", "Acidente"], lista: true },
    { key: "nivel", label: "Nível de risco", tipo: "select", opcoes: NIVEL, lista: true },
    { key: "responsavel", label: "Responsável", lista: true },
    { key: "medida", label: "Medida de controle", tipo: "area" },
  ] },
  recrutamento: { tabela: "rh_vagas", nome: "Recrutamento (vagas)", tituloLabel: "Cargo da vaga", status: ["aberta", "em seleção", "preenchida", "cancelada"], dataLabel: "Abertura", campos: [
    { key: "quantidade", label: "Quantidade", tipo: "numero", lista: true },
    { key: "tomador", label: "Contrato / tomador", lista: true },
    { key: "motivo", label: "Motivo", tipo: "select", opcoes: ["Aumento de quadro", "Substituição", "Novo contrato"], lista: true },
    { key: "solicitante", label: "Solicitante" },
    { key: "salario", label: "Salário oferecido (R$)", tipo: "numero" },
    { key: "requisitos", label: "Requisitos", tipo: "area" },
  ] },
  selecao: { tabela: "rh_candidatos", nome: "Seleção (candidatos)", tituloLabel: "Nome do candidato", status: ["triagem", "entrevista", "teste", "aprovado", "reprovado", "contratado"], dataLabel: "Data de inscrição", campos: [
    { key: "vaga", label: "Vaga", lista: true },
    { key: "telefone", label: "Telefone", lista: true },
    { key: "origem", label: "Origem", tipo: "select", opcoes: ["Indicação", "Site", "LinkedIn", "Agência", "Outro"] },
    { key: "nota", label: "Nota (0–10)", tipo: "numero", lista: true },
    { key: "observacoes", label: "Observações", tipo: "area" },
  ] },
  cargos: { tabela: "rh_cargos", nome: "Cargos e salários", tituloLabel: "Cargo", status: ["ativo", "inativo"], campos: [
    { key: "cbo", label: "CBO", lista: true },
    { key: "nivel", label: "Nível", tipo: "select", opcoes: ["Operacional", "Técnico", "Administrativo", "Liderança", "Gestão"], lista: true },
    { key: "salario_min", label: "Salário mínimo (R$)", tipo: "numero", lista: true },
    { key: "salario_med", label: "Salário médio (R$)", tipo: "numero", lista: true },
    { key: "salario_max", label: "Salário máximo (R$)", tipo: "numero", lista: true },
    { key: "descricao", label: "Descrição / atribuições", tipo: "area" },
  ] },
  pesquisas: { tabela: "rh_pesquisas", nome: "Pesquisas (clima / engajamento)", tituloLabel: "Pesquisa", status: ["rascunho", "aberta", "encerrada"], dataLabel: "Encerramento", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Clima", "Engajamento", "eNPS", "Psicossocial (NR-1)", "Outra"], lista: true },
    { key: "publico", label: "Público", lista: true },
    { key: "respostas", label: "Respostas", tipo: "numero", lista: true },
    { key: "resultado", label: "Resultado (%)", tipo: "numero", lista: true },
    { key: "perguntas", label: "Perguntas", tipo: "area" },
  ] },
  entrevistas: { tabela: "rh_entrevistas", nome: "Entrevistas", tituloLabel: "Entrevistado", status: ["agendada", "realizada", "não compareceu", "cancelada"], dataLabel: "Data", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Seleção", "Desligamento", "Feedback", "Retorno de férias", "Outra"], lista: true },
    { key: "entrevistador", label: "Entrevistador", lista: true },
    { key: "hora", label: "Hora", lista: true },
    { key: "parecer", label: "Parecer", tipo: "area" },
  ] },
  avaliacoes: { tabela: "rh_avaliacoes", nome: "Avaliações", tituloLabel: "Ciclo (ex.: 2026-S2)", colaborador: true, status: ["pendente", "em andamento", "concluída"], dataLabel: "Data", campos: [
    { key: "avaliador", label: "Avaliador", lista: true },
    { key: "desempenho", label: "Desempenho (1–5)", tipo: "select", opcoes: NOTA, lista: true },
    { key: "potencial", label: "Potencial (1–5)", tipo: "select", opcoes: NOTA, lista: true },
    { key: "comportamento", label: "Comportamento (1–5)", tipo: "select", opcoes: NOTA },
    { key: "tecnica", label: "Técnica (1–5)", tipo: "select", opcoes: NOTA },
    { key: "comentarios", label: "Comentários", tipo: "area" },
  ] },
  desligamentos: { tabela: "rh_desligamentos", nome: "Desligamentos", tituloLabel: "Motivo resumido", colaborador: true, status: ["em processo", "concluído"], dataLabel: "Data do desligamento", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Pedido de demissão", "Sem justa causa", "Justa causa", "Fim de contrato", "Acordo"], lista: true },
    { key: "voluntario", label: "Voluntário?", tipo: "select", opcoes: ["Sim", "Não"], lista: true },
    { key: "recontratavel", label: "Recontratável?", tipo: "select", opcoes: ["Sim", "Não"], lista: true },
    { key: "entrevista_saida", label: "Entrevista de saída", tipo: "area" },
  ] },
  metas: { tabela: "rh_metas", nome: "Metas", tituloLabel: "Meta", colaborador: true, status: ["ativa", "atingida", "não atingida", "cancelada"], dataLabel: "Prazo", campos: [
    { key: "indicador", label: "Indicador", lista: true },
    { key: "alvo", label: "Alvo", tipo: "numero", lista: true },
    { key: "realizado", label: "Realizado", tipo: "numero", lista: true },
    { key: "peso", label: "Peso", tipo: "numero" },
    { key: "menor_melhor", label: "Menor é melhor?", tipo: "select", opcoes: ["Sim", "Não"] },
  ] },
  pdi: { tabela: "rh_pdi", nome: "PDI (plano de desenvolvimento)", tituloLabel: "Ação de desenvolvimento", colaborador: true, status: ["planejada", "em andamento", "concluída", "cancelada"], dataLabel: "Prazo", campos: [
    { key: "competencia", label: "Competência a desenvolver", lista: true },
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Treinamento", "Mentoria", "Projeto", "Leitura", "Curso externo"], lista: true },
    { key: "responsavel", label: "Responsável", lista: true },
    { key: "resultado", label: "Resultado esperado", tipo: "area" },
  ] },
};
