// Fluxo de decisão humana (browser-safe). O servidor e o banco reaplicam as mesmas regras.
import { z } from "zod";
import type { Achado, Decisao } from "./avaliacao";

export const ACOES = ["aprovar", "aprovar_com_ressalva", "rejeitar", "solicitar_ajuste", "encaminhar_gestor"] as const;
export type Acao = (typeof ACOES)[number];
export const ROTULO_ACAO: Record<Acao, string> = { aprovar: "Aprovar", aprovar_com_ressalva: "Aprovar com ressalva", rejeitar: "Rejeitar", solicitar_ajuste: "Solicitar ajuste", encaminhar_gestor: "Encaminhar para gestor" };
/** Rótulo de aprendizado: toda decisão humana grava um (vira caso de regressão). */
export const ROTULOS = ["fraude_confirmada", "erro_de_lancamento", "legitimo", "dado_incompleto"] as const;
export type Rotulo = (typeof ROTULOS)[number];
export const NOME_ROTULO: Record<Rotulo, string> = { fraude_confirmada: "Fraude confirmada", erro_de_lancamento: "Erro de lançamento", legitimo: "Legítimo", dado_incompleto: "Dado incompleto" };
/** Decisão que o motor deveria ter dado, segundo o rótulo humano. */
export function decisaoEsperada(rotulo: Rotulo, acao: Acao): Decisao {
  if (rotulo === "fraude_confirmada") return "bloqueado";
  if (rotulo === "legitimo") return acao === "aprovar_com_ressalva" ? "ressalva" : "aprovado";
  return "retido";
}
/** Comentário é opcional; o motivo da taxonomia e o rótulo são obrigatórios. */
export const entradaDecisao = z.object({ avaliacao_id: z.string().uuid(), acao: z.enum(ACOES), motivo_codigo: z.string().min(2).max(60), rotulo: z.enum(ROTULOS), comentario: z.string().trim().max(2000).default(""), anexo_path: z.string().max(500).nullable().optional() });
export type EntradaDecisao = z.infer<typeof entradaDecisao>;
export interface Limite { filial_id: string | null; valor_min: number; valor_max: number | null; perfil_aprovador: string }
export interface Motivo { codigo: string; ativo: boolean; exige_anexo: boolean; exige_segundo_aprovador: boolean }
export interface DecisaoAnterior { usuario_id: string; acao: Acao; etapa: "unica" | "primeira" | "segunda"; created_at: string }

/** Supervisor = fiscal/analista (1), gestor (2), controladoria = gerente geral/admin (3). */
export const NIVEL_PERFIL: Record<string, number> = { analista: 1, fiscal: 1, gestor: 2, gerente_geral: 3, admin: 3 };
export const NOME_NIVEL = ["—", "supervisor", "gestor", "controladoria"] as const;
export const nivelUsuario = (papeis: readonly string[]) => Math.max(0, ...papeis.map((p) => NIVEL_PERFIL[p] ?? 0));

/** Faixa (mín, máx]: "até 500" inclui 500; a filial tem prioridade sobre a regra geral. */
export function alcadaPorValor(valor: number, filial: string | null, lim: readonly Limite[]): string | null {
  return lim.filter((l) => (!l.filial_id || l.filial_id === filial) && valor >= l.valor_min && (l.valor_max == null || valor <= l.valor_max))
    .sort((x, y) => (x.filial_id ? 0 : 1) - (y.filial_id ? 0 : 1) || x.valor_min - y.valor_min)[0]?.perfil_aprovador ?? null;
}
export const nivelExigido = (valor: number, filial: string | null, lim: readonly Limite[]) => { const p = alcadaPorValor(valor, filial, lim); return p ? NIVEL_PERFIL[p] ?? 3 : 3; };

export interface EntradaFluxo {
  avaliacao: { decisao: Decisao; achados: Achado[]; filial_id: string | null };
  valor: number; lancado_por: string | null; usuario: { id: string; papeis: string[] };
  acao: Acao; motivo: Motivo | null; anexo: string | null; comentario: string; anteriores: DecisaoAnterior[]; limites: Limite[];
}
export interface SaidaFluxo { permitido: boolean; erros: string[]; etapa: "unica" | "primeira" | "segunda"; liberado: boolean; tipo_bloqueio: "duro" | "suave" | "score" | "nenhum" }

export function decidirFluxo(e: EntradaFluxo): SaidaFluxo {
  const erros: string[] = [];
  const duro = e.avaliacao.achados.some((a) => a.bloqueio_duro), suave = e.avaliacao.achados.some((a) => a.bloqueio_suave);
  const tipo_bloqueio = duro ? "duro" : suave ? "suave" : e.avaliacao.decisao === "retido" || e.avaliacao.decisao === "bloqueado" ? "score" : "nenhum";
  if (e.lancado_por && e.lancado_por === e.usuario.id) erros.push("Quem lançou não pode decidir o próprio abastecimento.");
  const exig = nivelExigido(e.valor, e.avaliacao.filial_id, e.limites);
  if (e.acao === "encaminhar_gestor") { if (nivelUsuario(e.usuario.papeis) < 1) erros.push("Sem perfil de revisão."); }
  else if (nivelUsuario(e.usuario.papeis) < exig) erros.push(`Valor exige alçada de ${NOME_NIVEL[exig]}.`);
  if (!e.motivo || !e.motivo.ativo) erros.push("Escolha um motivo ativo da lista.");
  if (e.motivo?.exige_anexo && !e.anexo?.trim()) erros.push("Este motivo exige anexo.");
  const libera = e.acao === "aprovar" || e.acao === "aprovar_com_ressalva";
  let etapa: SaidaFluxo["etapa"] = "unica";
  if (libera && e.motivo?.exige_segundo_aprovador) {
    const ord = [...e.anteriores].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const ult = ord.at(-1);
    if (ult?.etapa === "primeira") { etapa = "segunda"; if (ult.usuario_id === e.usuario.id) erros.push("O segundo aprovador precisa ser outra pessoa."); }
    else etapa = "primeira";
  }
  return { permitido: erros.length === 0, erros, etapa, liberado: erros.length === 0 && libera && etapa !== "primeira", tipo_bloqueio };
}

/** Situação atual: a avaliação vale até uma liberação formal (decisão única ou segunda aprovação). */
export function situacaoFluxo(decisao: Decisao, decisoes: DecisaoAnterior[]) {
  const ult = [...decisoes].sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
  if (!ult) return decisao === "aprovado" || decisao === "ressalva" ? "sem_intervencao" : "aguardando_revisao";
  if (ult.acao === "rejeitar") return "rejeitado";
  if (ult.acao === "solicitar_ajuste") return "ajuste_solicitado";
  if (ult.acao === "encaminhar_gestor") return "encaminhado_gestor";
  return ult.etapa === "primeira" ? "aguardando_segundo_aprovador" : "liberado";
}
