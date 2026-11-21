import type { ConfigCrud } from "./CrudRh";
import { nivelRiscoNr1, percentualMeta } from "@/lib/rh-academy";
import { brlValor } from "@/lib/format";

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

const NIVEL = ["Baixo", "Moderado", "Alto", "Crítico"];
const FATORES = ["Sobrecarga de trabalho", "Assédio", "Pressão por prazos", "Isolamento", "Falta de autonomia", "Clareza de papel", "Relações interpessoais", "Violência no trabalho"];
const NOTA = ["1", "2", "3", "4", "5"];

export const CFG: Record<string, ConfigCrud> = {
  nr1: { tabela: "rh_nr1", nome: "NR-1 (riscos psicossociais / GRO)", tituloLabel: "Perigo identificado", status: ["identificado", "plano em ação", "mitigado", "encerrado"], dataLabel: "Prazo", campos: [
    { key: "setor", label: "Área / função", lista: true, obrigatorio: true },
    { key: "fator", label: "Fator de risco", tipo: "select", opcoes: FATORES, lista: true, obrigatorio: true },
    { key: "categoria", label: "Categoria", tipo: "select", opcoes: ["Psicossocial", "Ergonômico", "Físico", "Químico", "Biológico", "Acidente"] },
    { key: "probabilidade", label: "Probabilidade (1–5)", tipo: "numero", min: 1, max: 5, lista: true, obrigatorio: true },
    { key: "severidade", label: "Severidade (1–5)", tipo: "numero", min: 1, max: 5, lista: true, obrigatorio: true },
    { key: "nivel", label: "Nível de risco", tipo: "select", opcoes: NIVEL, lista: true },
    { key: "responsavel", label: "Responsável", lista: true },
    { key: "medida", label: "Ações de mitigação", tipo: "area" },
  ],
  calcular: (d) => ({ nivel: nivelRiscoNr1(typeof d.probabilidade === "number" ? d.probabilidade : null, typeof d.severidade === "number" ? d.severidade : null) }),
  topo: (l) => [
    { label: "Riscos mapeados", valor: l.length },
    { label: "Alto / Crítico", valor: l.filter((r) => ["Alto", "Crítico"].includes(String(r.dados.nivel ?? "")) && r.status !== "encerrado").length, tom: "bad" },
    { label: "Mitigados", valor: l.filter((r) => r.status === "mitigado").length, tom: "good" },
  ] },
  recrutamento: { tabela: "rh_vagas", nome: "Recrutamento (vagas)", tituloLabel: "Cargo da vaga", status: ["aberta", "em seleção", "pausada", "preenchida", "cancelada"], dataLabel: "Abertura", campos: [
    { key: "area", label: "Área", lista: true, obrigatorio: true },
    { key: "quantidade", label: "Vagas (headcount)", tipo: "numero", min: 1, lista: true },
    { key: "tomador", label: "Contrato / tomador", lista: true },
    { key: "motivo", label: "Motivo", tipo: "select", opcoes: ["Aumento de quadro", "Substituição", "Novo contrato"] },
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["CLT", "PJ", "Estágio", "Temporário", "Aprendiz"] },
    { key: "modalidade", label: "Modalidade", tipo: "select", opcoes: ["Presencial", "Híbrido", "Remoto"] },
    { key: "senioridade", label: "Senioridade", tipo: "select", opcoes: ["Júnior", "Pleno", "Sênior", "Especialista", "Coordenação", "Gerência"], lista: true },
    { key: "salario", label: "Salário mín. (R$)", tipo: "numero", min: 0, lista: true },
    { key: "salario_max", label: "Salário máx. (R$)", tipo: "numero", min: 0, lista: true },
    { key: "prazo", label: "Prazo", tipo: "data", lista: true },
    { key: "responsavel", label: "Recrutador", lista: true },
    { key: "solicitante", label: "Solicitante" },
    { key: "requisitos", label: "Requisitos / descrição", tipo: "area" },
  ],
  topo: (l) => {
    const abertas = l.filter((v) => v.status === "aberta" || v.status === "em seleção");
    const pontos = abertas.map((v) => {
      const a = n(v.dados.salario), b = n(v.dados.salario_max);
      return a != null && b != null ? (a + b) / 2 : a ?? b;
    }).filter((x): x is number => x != null);
    return [
      { label: "Vagas abertas", valor: abertas.length, tom: "good" },
      { label: "Posições a preencher", valor: abertas.reduce((s, v) => s + (n(v.dados.quantidade) ?? 1), 0), dica: "Soma do headcount das abertas" },
      { label: "Faixa média", valor: brlValor(pontos.length ? pontos.reduce((a, b) => a + b, 0) / pontos.length : null), dica: "Ponto médio das vagas abertas" },
    ];
  } },
  selecao: { tabela: "rh_candidatos", nome: "Seleção (candidatos)", tituloLabel: "Nome do candidato", status: ["triagem", "teste", "entrevista RH", "entrevista técnica", "proposta", "contratado", "reprovado"], dataLabel: "Atualizado em", campos: [
    { key: "vaga", label: "Vaga", lista: true, obrigatorio: true },
    { key: "email", label: "E-mail", tipo: "email" },
    { key: "telefone", label: "Telefone", lista: true },
    { key: "nota", label: "Score (0–100)", tipo: "numero", min: 0, max: 100, lista: true },
    { key: "origem", label: "Fonte", tipo: "select", opcoes: ["LinkedIn", "Gupy", "Indicação", "Site", "Agência", "Banco de talentos"], lista: true },
    { key: "observacoes", label: "Observações", tipo: "area" },
  ],
  topo: (l) => {
    const contratados = l.filter((c) => c.status === "contratado").length;
    return [
      { label: "Candidatos no funil", valor: l.filter((c) => !["contratado", "reprovado"].includes(c.status)).length },
      { label: "Contratados", valor: contratados, tom: "good" },
      { label: "Aproveitamento", valor: l.length ? `${Math.round((contratados / l.length) * 100)}%` : "Sem base", dica: "Contratados ÷ total de candidatos" },
    ];
  } },
  cargos: { tabela: "rh_cargos", nome: "Cargos e salários", tituloLabel: "Cargo", status: ["ativo", "inativo"], campos: [
    { key: "cbo", label: "Código / CBO", lista: true, obrigatorio: true },
    { key: "area", label: "Área", lista: true },
    { key: "nivel", label: "Nível", tipo: "select", opcoes: ["Operacional", "Júnior", "Pleno", "Sênior", "Especialista", "Coordenação", "Gerência", "Diretoria"], lista: true },
    { key: "salario_min", label: "Faixa mín. (R$)", tipo: "numero", min: 0, lista: true },
    { key: "salario_med", label: "Ponto médio (R$)", tipo: "numero", min: 0, lista: true },
    { key: "salario_max", label: "Faixa máx. (R$)", tipo: "numero", min: 0, lista: true },
    { key: "amplitude", label: "Amplitude (%)", tipo: "numero", lista: true },
    { key: "descricao", label: "Responsabilidades", tipo: "area" },
  ],
  calcular: (d) => {
    const a = n(d.salario_min), b = n(d.salario_max);
    return { amplitude: a && b != null ? Math.round(((b - a) / a) * 100) : null };
  },
  topo: (l) => {
    const ativos = l.filter((c) => c.status === "ativo");
    const mids = ativos.map((c) => n(c.dados.salario_med)).filter((x): x is number => x != null);
    return [
      { label: "Cargos ativos", valor: ativos.length, tom: "good" },
      { label: "Ponto médio geral", valor: brlValor(mids.length ? mids.reduce((a, b) => a + b, 0) / mids.length : null), dica: "Média dos pontos médios dos cargos ativos" },
      { label: "Áreas cobertas", valor: new Set(ativos.map((c) => String(c.dados.area ?? "")).filter(Boolean)).size },
    ];
  } },
  pesquisas: { tabela: "rh_pesquisas", nome: "Pesquisas (clima / engajamento)", tituloLabel: "Pesquisa", status: ["planejada", "em campo", "concluída", "cancelada"], dataLabel: "Fim", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Clima", "Engajamento", "eNPS", "Pulso", "Diversidade", "Desligamento", "Psicossocial (NR-1)"], lista: true, obrigatorio: true },
    { key: "publico", label: "Público", lista: true },
    { key: "inicio", label: "Início", tipo: "data", lista: true },
    { key: "convidados", label: "Convidados", tipo: "numero", min: 0, lista: true },
    { key: "respostas", label: "Respondentes", tipo: "numero", min: 0, lista: true },
    { key: "resultado", label: "Adesão (%)", tipo: "numero", lista: true },
    { key: "nps", label: "eNPS", tipo: "numero", min: -100, max: 100, lista: true },
    { key: "perguntas", label: "Perguntas", tipo: "area" },
  ],
  calcular: (d) => {
    const c = n(d.convidados), r = n(d.respostas);
    return { resultado: c && r != null ? Math.round((r / c) * 100) : null };
  },
  topo: (l) => {
    const ades = l.map((p) => n(p.dados.resultado)).filter((x): x is number => x != null);
    const nps = l.filter((p) => p.status === "concluída").map((p) => n(p.dados.nps)).filter((x): x is number => x != null);
    const media = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    const ad = media(ades), np = media(nps);
    return [
      { label: "Pesquisas", valor: l.length },
      { label: "Adesão média", valor: ad == null ? "—" : `${ad}%`, dica: "Respondentes ÷ convidados", ...(ad == null ? {} : { tom: ad >= 70 ? "good" as const : "bad" as const }) },
      { label: "eNPS médio", valor: np ?? "—", dica: "Somente pesquisas concluídas", ...(np == null ? {} : { tom: np >= 50 ? "good" as const : "bad" as const }) },
    ];
  } },
  entrevistas: { tabela: "rh_entrevistas", nome: "Entrevistas", tituloLabel: "Candidato / entrevistado", status: ["agendada", "realizada", "não compareceu", "cancelada"], dataLabel: "Data", campos: [
    { key: "vaga", label: "Vaga", lista: true },
    { key: "entrevistador", label: "Entrevistador", lista: true },
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["RH", "Técnica", "Painel", "Fit cultural", "Seleção", "Desligamento", "Feedback", "Retorno de férias", "Outra"], lista: true },
    { key: "hora", label: "Hora", lista: true },
    { key: "nota", label: "Nota (0–5)", tipo: "numero", min: 0, max: 5, lista: true },
    { key: "parecer", label: "Parecer", tipo: "area" },
  ],
  topo: (l) => {
    const realizadas = l.filter((e) => e.status === "realizada");
    const notas = realizadas.map((e) => n(e.dados.nota)).filter((x): x is number => x != null);
    return [
      { label: "Agendadas", valor: l.filter((e) => e.status === "agendada").length },
      { label: "Realizadas", valor: realizadas.length, tom: "good" },
      { label: "Nota média", valor: notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1).replace(".", ",") : "—", dica: "Escala de 0 a 5, só realizadas" },
    ];
  } },
  avaliacoes: { tabela: "rh_avaliacoes", nome: "Avaliações", tituloLabel: "Ciclo (ex.: 2026-S2)", colaborador: true, status: ["pendente", "enviada", "em andamento", "concluída"], dataLabel: "Data", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Autoavaliação", "Gestor", "Par", "180°", "360°", "Calibração"], lista: true },
    { key: "competencia", label: "Competência", tipo: "select", opcoes: ["Resultado", "Colaboração", "Liderança", "Execução", "Inovação", "Comunicação"], lista: true },
    { key: "avaliador", label: "Avaliador", lista: true },
    { key: "desempenho", label: "Desempenho (1–5)", tipo: "select", opcoes: NOTA, lista: true },
    { key: "potencial", label: "Potencial (1–5)", tipo: "select", opcoes: NOTA, lista: true },
    { key: "comportamento", label: "Comportamento (1–5)", tipo: "select", opcoes: NOTA },
    { key: "tecnica", label: "Técnica (1–5)", tipo: "select", opcoes: NOTA },
    { key: "comentarios", label: "Comentários", tipo: "area" },
  ],
  topo: (l) => {
    const conc = l.filter((a) => a.status === "concluída");
    const notas = conc.map((a) => Number(a.dados.desempenho)).filter((x) => Number.isFinite(x) && x > 0);
    const pend = l.length - conc.length;
    return [
      { label: "Concluídas", valor: conc.length, tom: "good" },
      { label: "Pendentes", valor: pend, tom: pend ? "bad" : "good" },
      { label: "Nota média", valor: notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(2).replace(".", ",") : "—", dica: "Desempenho de 1 a 5, só concluídas" },
    ];
  } },
  desligamentos: { tabela: "rh_desligamentos", nome: "Desligamentos", tituloLabel: "Motivo resumido", colaborador: true, status: ["em processo", "concluído"], dataLabel: "Data do desligamento", campos: [
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Pedido de demissão", "Sem justa causa", "Justa causa", "Fim de contrato", "Aposentadoria", "Acordo"], lista: true, obrigatorio: true },
    { key: "voluntario", label: "Voluntário?", tipo: "select", opcoes: ["Sim", "Não"], lista: true },
    { key: "recontratavel", label: "Recontratável?", tipo: "select", opcoes: ["Sim", "Não"], lista: true },
    { key: "entrevista_feita", label: "Entrevista de saída feita?", tipo: "select", opcoes: ["Sim", "Não"], lista: true },
    { key: "ativos_devolvidos", label: "Ativos devolvidos?", tipo: "select", opcoes: ["Sim", "Não", "Parcial"] },
    { key: "custo", label: "Custo (R$)", tipo: "numero", min: 0, lista: true },
    { key: "risco", label: "Risco trabalhista", tipo: "select", opcoes: ["Baixo", "Médio", "Alto"], lista: true },
    { key: "entrevista_saida", label: "Entrevista de saída", tipo: "area" },
  ],
  topo: (l) => {
    const custos = l.map((d) => n(d.dados.custo)).filter((x): x is number => x != null);
    const sem = l.filter((d) => d.dados.entrevista_feita === "Não").length;
    const alto = l.filter((d) => d.dados.risco === "Alto").length;
    const vol = l.filter((d) => d.dados.tipo === "Pedido de demissão" || d.dados.voluntario === "Sim").length;
    return [
      { label: "Desligamentos", valor: l.length, dica: `${vol} voluntários` },
      { label: "Custo total", valor: brlValor(custos.length ? custos.reduce((a, b) => a + b, 0) : null), dica: "Soma dos custos informados" },
      { label: "Sem entrevista", valor: sem, tom: sem ? "bad" : "good" },
      { label: "Risco trabalhista alto", valor: alto, tom: alto ? "bad" : "good" },
    ];
  } },
  metas: { tabela: "rh_metas", nome: "Metas", tituloLabel: "Meta", colaborador: true, status: ["não iniciada", "ativa", "em risco", "atingida", "não atingida", "cancelada"], dataLabel: "Prazo", campos: [
    { key: "area", label: "Área", lista: true },
    { key: "indicador", label: "Indicador", lista: true },
    { key: "alvo", label: "Alvo", tipo: "numero", obrigatorio: true, lista: true },
    { key: "realizado", label: "Realizado", tipo: "numero", lista: true },
    { key: "progresso", label: "Progresso (%)", tipo: "numero", lista: true },
    { key: "peso", label: "Peso (%)", tipo: "numero", min: 0, max: 100 },
    { key: "menor_melhor", label: "Menor é melhor?", tipo: "select", opcoes: ["Sim", "Não"] },
    { key: "inicio", label: "Início", tipo: "data" },
  ],
  calcular: (d) => ({ progresso: percentualMeta(n(d.realizado), n(d.alvo), d.menor_melhor === "Sim") }),
  topo: (l) => {
    const pcts = l.filter((m) => m.status !== "cancelada").map((m) => percentualMeta(n(m.dados.realizado), n(m.dados.alvo), m.dados.menor_melhor === "Sim")).filter((x): x is number => x != null);
    const med = pcts.length ? Math.round(pcts.reduce((a, b) => a + Math.min(b, 100), 0) / pcts.length) : null;
    const risco = l.filter((m) => m.status === "em risco").length;
    return [
      { label: "Progresso médio", valor: med == null ? "—" : `${med}%`, dica: "Realizado ÷ alvo, limitado a 100%", ...(med == null ? {} : { tom: med >= 80 ? "good" as const : "bad" as const }) },
      { label: "Em andamento", valor: l.filter((m) => m.status === "ativa").length },
      { label: "Em risco", valor: risco, tom: risco ? "bad" : "good" },
    ];
  } },
  pdi: { tabela: "rh_pdi", nome: "PDI (plano de desenvolvimento)", tituloLabel: "Ação de desenvolvimento", colaborador: true, status: ["planejada", "em andamento", "atrasada", "concluída", "cancelada"], dataLabel: "Prazo", campos: [
    { key: "competencia", label: "Competência a desenvolver", lista: true, obrigatorio: true },
    { key: "tipo", label: "Tipo", tipo: "select", opcoes: ["Treinamento", "Curso", "Curso externo", "Mentoria", "Coaching", "Projeto", "Leitura", "Certificação"], lista: true },
    { key: "responsavel", label: "Responsável", lista: true },
    { key: "mentor", label: "Mentor", lista: true },
    { key: "progresso", label: "Progresso (%)", tipo: "numero", min: 0, max: 100, lista: true },
    { key: "gap", label: "Lacuna identificada", tipo: "area" },
    { key: "resultado", label: "Resultado esperado", tipo: "area" },
  ],
  topo: (l) => {
    const ativos = l.filter((x) => x.status !== "cancelada");
    const pr = ativos.map((x) => n(x.dados.progresso)).filter((x): x is number => x != null);
    const med = pr.length ? Math.round(pr.reduce((a, b) => a + b, 0) / pr.length) : null;
    const atras = l.filter((x) => x.status === "atrasada").length;
    return [
      { label: "Planos em andamento", valor: l.filter((x) => x.status === "em andamento").length },
      { label: "Concluídos", valor: l.filter((x) => x.status === "concluída").length, tom: "good" },
      { label: "Atrasados", valor: atras, tom: atras ? "bad" : "good" },
      { label: "Progresso médio", valor: med == null ? "—" : `${med}%`, dica: "Sem contar cancelados", ...(med == null ? {} : { tom: med >= 60 ? "good" as const : "bad" as const }) },
    ];
  } },
};
