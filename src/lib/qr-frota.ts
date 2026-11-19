/** QR codes por placa (abastecimento e manutenção), regras do lançamento do motorista e da esteira de manutenção.
 *  Browser-safe e testado; espelha motorista_lancar_abastecimento e manut_mover_solicitacao (SQL). */

import { normPlaca } from "./placa";
export const placaSlug = (p: string) => normPlaca(p);
export const urlQrAbastecer = (origem: string, placa: string) => `${origem}/qr/abastecer/${placaSlug(placa)}`;
export const urlQrManutencao = (origem: string, placa: string) => `${origem}/qr/manutencao/${placaSlug(placa)}`;

/** As 3 fotos obrigatórias, na ordem em que o motorista tira. */
export const FOTOS_ABASTECIMENTO = [
  { key: "bomba", titulo: "Foto da bomba", dica: "Mostre o visor da bomba com os litros e o valor." },
  { key: "hodometro", titulo: "Foto do hodômetro", dica: "Mostre o painel do carro com o km bem legível." },
  { key: "cupom", titulo: "Foto do cupom fiscal", dica: "O cupom inteiro, reto e sem sombra." },
] as const;
export type TipoFoto = (typeof FOTOS_ABASTECIMENTO)[number]["key"];

export type LancamentoMotorista = { data: string; litros: number | null; valor: number | null; km: number | null; fotos: Partial<Record<TipoFoto, string>> };

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);

/** Erros do lançamento antes de enviar (mesmas regras do banco). Lista vazia = pode enviar. */
export function errosLancamento(l: LancamentoMotorista, kmAtual: number | null, hoje: string): string[] {
  const e: string[] = [];
  const faltam = FOTOS_ABASTECIMENTO.filter((f) => !l.fotos[f.key]).map((f) => f.titulo.replace("Foto d", "").replace(/^[oa] /, ""));
  if (faltam.length) e.push(`Falta a foto: ${faltam.join(", ")}.`);
  if (l.litros == null || l.litros <= 0 || l.litros > 2000) e.push("Informe os litros abastecidos.");
  if (l.valor == null || l.valor <= 0) e.push("Informe o valor total pago.");
  if (l.km == null || l.km <= 0) e.push("Informe o km do hodômetro.");
  else if (kmAtual != null && l.km < kmAtual) e.push(`O km informado (${l.km}) é menor que o último registrado (${kmAtual}). Confira o hodômetro.`);
  const d = diasEntre(l.data, hoje);
  if (!l.data || Number.isNaN(d) || d < 0 || d > 3) e.push("A data deve ser de hoje ou dos últimos 3 dias.");
  return e;
}

/** Preço por litro para o motorista conferir (pista de digitação errada). */
export function precoLitro(litros: number | null, valor: number | null): number | null {
  return litros && valor ? Math.round((valor / litros) * 1000) / 1000 : null;
}

// ---------- Esteira (kanban) ----------
export type TipoEtapa = "inicial" | "normal" | "final" | "cancelada";
export type Etapa = { id: string; nome: string; ordem: number; tipo: TipoEtapa; ativo: boolean };

/** Ordem das colunas: ativas por ordem; Cancelada sempre por último. */
export function colunas(etapas: Etapa[]): Etapa[] {
  return etapas.filter((e) => e.ativo).sort((a, b) => (a.tipo === "cancelada" ? 1 : 0) - (b.tipo === "cancelada" ? 1 : 0) || a.ordem - b.ordem);
}

/** Mover exige motivo ao cancelar ou ao reabrir algo encerrado (Concluída/Cancelada). */
export function exigeMotivoMover(de: TipoEtapa, para: TipoEtapa): boolean {
  return para === "cancelada" || de === "final" || de === "cancelada";
}

/** Ordem para uma nova etapa: logo antes de Concluída. */
export function ordemNovaEtapa(etapas: Etapa[]): number {
  const final = etapas.find((e) => e.tipo === "final")?.ordem ?? 90;
  const antes = etapas.filter((e) => e.ordem < final).reduce((m, e) => Math.max(m, e.ordem), 0);
  return antes + Math.max(1, Math.floor((final - antes) / 2));
}

/** Dias parado na etapa atual (a partir da última movimentação). */
export const diasNaEtapa = (desde: string, agora = new Date()) => Math.max(0, Math.floor((agora.getTime() - new Date(desde).getTime()) / 864e5));
