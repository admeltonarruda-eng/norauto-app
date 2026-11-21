// Pesquisa de satisfação do cliente com a locação Norauto (browser-safe): perguntas, validação e indicadores.
export const PERGUNTAS_SATISFACAO = [
  { id: "disponibilidade", dimensao: "Entrega", texto: "Os veículos estão disponíveis quando a sua operação precisa?" },
  { id: "pontualidade", dimensao: "Entrega", texto: "As entregas e trocas de veículos acontecem no prazo combinado?" },
  { id: "conservacao", dimensao: "Veículo", texto: "Como você avalia o estado de conservação e limpeza dos veículos?" },
  { id: "documentacao", dimensao: "Veículo", texto: "A documentação dos veículos (CRLV, laudos, tacógrafo) está sempre em dia?" },
  { id: "preventiva", dimensao: "Manutenção", texto: "As manutenções preventivas são feitas sem atrapalhar sua operação?" },
  { id: "corretiva", dimensao: "Manutenção", texto: "Quando o veículo quebra, a solução é rápida?" },
  { id: "reserva", dimensao: "Manutenção", texto: "O veículo reserva é entregue no prazo quando necessário?" },
  { id: "atendimento", dimensao: "Atendimento", texto: "A equipe Norauto responde com rapidez e cordialidade?" },
  { id: "comunicacao", dimensao: "Atendimento", texto: "Você é avisado com clareza sobre agendamentos, vencimentos e ocorrências?" },
  { id: "faturamento", dimensao: "Gestão", texto: "As medições e notas fiscais chegam corretas e sem retrabalho?" },
  { id: "transparencia", dimensao: "Gestão", texto: "As informações sobre custos, O.S. e histórico dos veículos são transparentes?" },
  { id: "custo_beneficio", dimensao: "Gestão", texto: "Como você avalia o custo-benefício do contrato?" },
] as const;
export type PerguntaId = (typeof PERGUNTAS_SATISFACAO)[number]["id"];
export const INTERVALO_DIAS_PESQUISA = 30; // um e-mail responde no máximo uma vez a cada 30 dias por contrato
export const NOTA_CRITICA = 2; // nota ≤ 2 em qualquer pergunta, ou recomendação ≤ 6, gera alerta para a equipe

export type RespostaPesquisa = { respostas: Record<string, number>; nps: number; sugestao?: string | null };

// ---- Configuração (padrão + por contrato) ----
export type Pergunta = { id: string; dimensao: string; texto: string; ativa?: boolean };
export type ConfigSatisfacao = { perguntas: Pergunta[]; intervaloDias: number; notaCritica: number; npsCritico: number; lembreteAtivo: boolean; lembreteIntervaloDias: number; lembreteMax: number };
export const CONFIG_PADRAO: ConfigSatisfacao = { perguntas: PERGUNTAS_SATISFACAO.map((p) => ({ ...p, ativa: true })), intervaloDias: INTERVALO_DIAS_PESQUISA, notaCritica: NOTA_CRITICA, npsCritico: 6, lembreteAtivo: true, lembreteIntervaloDias: 7, lembreteMax: 2 };
type LinhaCfg = { perguntas?: unknown; intervalo_dias?: number; nota_critica?: number; nps_critico?: number; lembrete_ativo?: boolean; lembrete_intervalo_dias?: number; lembrete_max?: number } | null | undefined;
/** O contrato sobrepõe o padrão; perguntas vazias/ausentes herdam as do padrão. */
export function resolverConfig(padrao: LinhaCfg, contrato?: LinhaCfg): ConfigSatisfacao {
  const de = (l: LinhaCfg, base: ConfigSatisfacao): ConfigSatisfacao => !l ? base : {
    perguntas: Array.isArray(l.perguntas) && l.perguntas.length ? (l.perguntas as Pergunta[]) : base.perguntas,
    intervaloDias: l.intervalo_dias ?? base.intervaloDias, notaCritica: l.nota_critica ?? base.notaCritica, npsCritico: l.nps_critico ?? base.npsCritico,
    lembreteAtivo: l.lembrete_ativo ?? base.lembreteAtivo, lembreteIntervaloDias: l.lembrete_intervalo_dias ?? base.lembreteIntervaloDias, lembreteMax: l.lembrete_max ?? base.lembreteMax,
  };
  return de(contrato, de(padrao, CONFIG_PADRAO));
}
export const perguntasAtivas = (c: ConfigSatisfacao) => c.perguntas.filter((p) => p.ativa !== false);
export function validarPerguntas(ps: Pergunta[]): string | null {
  const at = ps.filter((p) => p.ativa !== false);
  if (at.length < 10) return "Mantenha pelo menos 10 perguntas ativas.";
  if (ps.some((p) => !p.texto.trim() || !p.id)) return "Toda pergunta precisa de texto.";
  if (new Set(ps.map((p) => p.id)).size !== ps.length) return "Há perguntas repetidas.";
  return null;
}

/** Lembrete: só quem pode responder, respeitando o intervalo entre lembretes e o máximo por ciclo (desde a última resposta). */
export function deveLembrar(c: ConfigSatisfacao, ultimaResposta: string | null, lembretesNoCiclo: string[], agora = Date.now()) {
  if (!c.lembreteAtivo || c.lembreteMax <= 0) return false;
  if (!podeResponder(ultimaResposta, agora, c.intervaloDias).ok) return false;
  if (lembretesNoCiclo.length >= c.lembreteMax) return false;
  const ult = lembretesNoCiclo.map((x) => Date.parse(x)).sort((a, b) => b - a)[0];
  return ult == null || agora - ult >= c.lembreteIntervaloDias * 864e5;
}

export function validarPesquisa(r: RespostaPesquisa, perguntas: readonly Pergunta[] = PERGUNTAS_SATISFACAO): string | null {
  for (const p of perguntas.filter((x) => x.ativa !== false)) { const n = r.respostas?.[p.id]; if (!Number.isInteger(n) || n! < 1 || n! > 5) return `Responda: "${p.texto}"`; }
  if (!Number.isInteger(r.nps) || r.nps < 0 || r.nps > 10) return "Escolha uma nota de 0 a 10 para a recomendação.";
  if ((r.sugestao ?? "").length > 2000) return "A sugestão pode ter no máximo 2.000 caracteres.";
  return null;
}
export const mediaRespostas = (resp: Record<string, number>) => {
  const v = Object.values(resp).filter((n): n is number => typeof n === "number");
  return v.length ? Math.round((v.reduce((s, n) => s + n, 0) / v.length) * 100) / 100 : null;
};
export const ehCritica = (r: { respostas: Record<string, number>; nps: number }, c: Pick<ConfigSatisfacao, "notaCritica" | "npsCritico"> = CONFIG_PADRAO) =>
  r.nps <= c.npsCritico || Object.values(r.respostas).some((n) => n <= c.notaCritica);
export function podeResponder(ultimaEm: string | null, agora = Date.now(), intervaloDias = INTERVALO_DIAS_PESQUISA) {
  if (!ultimaEm) return { ok: true as const };
  const prox = Date.parse(ultimaEm) + intervaloDias * 864e5;
  return prox <= agora ? { ok: true as const } : { ok: false as const, proximaEm: new Date(prox).toISOString() };
}

type Linha = { respostas: Record<string, number>; nps: number; created_at: string; media?: number | null };
/** NPS = % promotores (9–10) − % detratores (0–6); satisfação = média 1–5; null quando não há respostas. */
export function indicadoresSatisfacao(rs: Linha[], criterio: (r: Linha) => boolean = (r) => ehCritica(r), perguntas: readonly Pergunta[] = PERGUNTAS_SATISFACAO) {
  const n = rs.length;
  const nps = n ? Math.round(((rs.filter((r) => r.nps >= 9).length - rs.filter((r) => r.nps <= 6).length) / n) * 100) : null;
  const medias = rs.map((r) => r.media ?? mediaRespostas(r.respostas)).filter((x): x is number => x != null);
  const media = medias.length ? Math.round((medias.reduce((s, x) => s + x, 0) / medias.length) * 100) / 100 : null;
  const porPergunta = perguntas.map((p) => {
    const v = rs.map((r) => r.respostas[p.id]).filter((x): x is number => typeof x === "number");
    return { ...p, media: v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 100) / 100 : null, respostas: v.length };
  });
  const meses = new Map<string, Linha[]>();
  for (const r of rs) { const m = r.created_at.slice(0, 7); meses.set(m, [...(meses.get(m) ?? []), r]); }
  const evolucao = [...meses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([mes, l]) => {
    const ms = l.map((r) => r.media ?? mediaRespostas(r.respostas)).filter((x): x is number => x != null);
    return { mes, respostas: l.length, media: ms.length ? Math.round((ms.reduce((s, x) => s + x, 0) / ms.length) * 100) / 100 : null,
      nps: Math.round(((l.filter((r) => r.nps >= 9).length - l.filter((r) => r.nps <= 6).length) / l.length) * 100) };
  });
  return { respostas: n, nps, media, criticas: rs.filter(criterio).length, porPergunta, evolucao };
}
