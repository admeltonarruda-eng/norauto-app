import { canonico, type LinhaAnalise } from "./aprovacao-posto";

export const PERFIS_AUTORIZAM_EXCLUSAO = ["admin", "gestor", "gerente_geral"] as const;
export function podeAutorizarExclusao(roles: readonly string[]) {
  return roles.some((r) => (PERFIS_AUTORIZAM_EXCLUSAO as readonly string[]).includes(r));
}
export function resultadoRevalidacao(linha: LinhaAnalise) {
  return { item_id: linha.item_id ?? null, linha: linha.linha, confirmada: linha.status === "confere", comparacao: canonico(linha) };
}
export function confirmacaoAtual(linha: LinhaAnalise, registro: { confirmada: boolean; comparacao: string }) {
  return registro.confirmada && registro.comparacao === canonico(linha) && linha.status === "confere";
}