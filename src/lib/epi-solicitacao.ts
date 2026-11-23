// Pedido de EPI (motivo + justificativa + itens) e devolução: regras browser-safe espelhadas
// pelo trigger tg_epi_solicitacoes e pelas RPCs epi_decidir_solicitacao / epi_registrar_devolucao.
import type { Motivo } from "./epi";

export type ItemPedido = { item_id: string; quantidade: number; tamanho: string };
export type StatusPedido = "pendente" | "aprovada" | "recusada" | "cancelada";
export const STATUS_PEDIDO_LABEL: Record<StatusPedido, string> = { pendente: "Aguardando aprovação", aprovada: "Aprovado · entregue", recusada: "Recusado", cancelada: "Cancelado" };

/** Problemas que impedem enviar o pedido (vazio = pode enviar). */
export function validarPedido(p: { colaborador_id: string; motivo: Motivo | ""; justificativa: string; itens: ItemPedido[] }): string[] {
  const e: string[] = [];
  if (!p.colaborador_id) e.push("Escolha o colaborador.");
  if (!p.motivo) e.push("Escolha o motivo.");
  if (p.motivo && p.motivo !== "primeira" && p.justificativa.trim().length < 5) e.push("Escreva a justificativa (mín. 5 letras).");
  const itens = p.itens.filter((i) => i.quantidade > 0);
  if (!itens.length) e.push("Escolha ao menos um equipamento.");
  if (itens.some((i) => i.quantidade > 50)) e.push("Máximo de 50 unidades por item.");
  return e;
}

/** Ajusta a quantidade de um item no carrinho (botões − / +): some ao chegar a 0, limite 50. */
export function mudarQuantidade(itens: ItemPedido[], item_id: string, delta: number, tamanho = ""): ItemPedido[] {
  const atual = itens.find((i) => i.item_id === item_id);
  const q = Math.max(0, Math.min(50, (atual?.quantidade ?? 0) + delta));
  const resto = itens.filter((i) => i.item_id !== item_id);
  return q ? [...resto, { item_id, quantidade: q, tamanho: atual?.tamanho ?? tamanho }] : resto;
}

/** Devolução válida: data entre a entrega e hoje, motivo informado, ainda não devolvida/anulada. */
export function validarDevolucao(e: { entregue_em: string; devolvido_em: string | null; anulada_em?: string | null }, data: string, motivo: string, hoje: string): string[] {
  const out: string[] = [];
  if (e.devolvido_em) out.push("Devolução já registrada.");
  if (e.anulada_em) out.push("Entrega anulada.");
  if (!data || data > hoje) out.push("Data da devolução inválida.");
  else if (data < e.entregue_em) out.push("A devolução não pode ser antes da entrega.");
  if (motivo.trim().length < 3) out.push("Informe o motivo da devolução.");
  return out;
}

/** Estado do item devolvido: só "bom" volta ao estoque (reutilizável). */
export type EstadoDevolucao = "bom" | "desgastado" | "danificado" | "contaminado" | "incompleto";
export const ESTADO_DEVOLUCAO_LABEL: Record<EstadoDevolucao, string> = {
  bom: "Bom estado · pode ser usado de novo", desgastado: "Desgastado", danificado: "Danificado / quebrado",
  contaminado: "Contaminado / sem higienização possível", incompleto: "Incompleto / faltando peça",
};
export function reutilizavelPorEstado(estado: EstadoDevolucao | ""): boolean { return estado === "bom"; }
/** Motivo gravado na devolução: motivo + estado avaliado (fica na ficha e na auditoria). */
export function motivoComEstado(motivo: string, estado: EstadoDevolucao): string {
  return `${motivo.trim()} · Estado: ${ESTADO_DEVOLUCAO_LABEL[estado]}`;
}
