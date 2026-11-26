// Fila de revisão e calibração automática (browser-safe, puros).
import type { Achado, Decisao } from "./avaliacao";
import { situacaoFluxo, type DecisaoAnterior } from "./decisao";

export interface ItemFila {
  avaliacao_id: string; abastecimento_id: string; filial_id: string | null; data: string; placa: string; veiculo_id: string | null; motorista: string | null; posto: string | null;
  litros: number; preco_litro: number | null; referencia: number | null; referencia_nivel: string | null; desvio_pct: number | null; score: number; classe_risco: string;
  decisao: Decisao; prazo_sla_horas: number | null; avaliado_em: string; achados: Achado[]; decisoes: DecisaoAnterior[];
}
export const SITUACOES_ABERTAS = new Set(["aguardando_revisao", "encaminhado_gestor", "aguardando_segundo_aprovador", "ajuste_solicitado"]);
export const situacao = (i: Pick<ItemFila, "decisao" | "decisoes">) => situacaoFluxo(i.decisao, i.decisoes);

/** Horas até estourar o SLA (negativo = vencido); null = sem SLA. */
export function slaRestanteHoras(avaliado_em: string, prazo: number | null, agora = Date.now()) {
  if (prazo == null) return null;
  return Math.round(((new Date(avaliado_em).getTime() + prazo * 3_600_000 - agora) / 3_600_000) * 10) / 10;
}
export const desvioPct = (preco: number | null, ref: number | null) => (preco != null && ref ? Math.round(((preco - ref) / ref) * 10000) / 100 : null);

/** Ordem padrão: maior score primeiro, depois SLA mais próximo de estourar (sem SLA por último). */
export function ordenarFila<T extends { score: number; avaliado_em: string; prazo_sla_horas: number | null }>(l: T[], agora = Date.now()) {
  const sla = (x: T) => slaRestanteHoras(x.avaliado_em, x.prazo_sla_horas, agora) ?? Number.POSITIVE_INFINITY;
  return [...l].sort((a, b) => b.score - a.score || sla(a) - sla(b));
}

export interface FiltrosFila { de?: string; ate?: string; filial?: string; decisao?: string; severidade?: string; codigo?: string; veiculo?: string; posto?: string; motorista?: string; scoreMin?: number; scoreMax?: number; abertos?: boolean }
const tem = (v: string | null | undefined, q?: string) => !q || (v ?? "").toLowerCase().includes(q.toLowerCase());
export function filtrarFila(l: ItemFila[], f: FiltrosFila) {
  return l.filter((i) => (!f.de || i.data >= f.de) && (!f.ate || i.data <= f.ate) && (!f.filial || i.filial_id === f.filial) && (!f.decisao || i.decisao === f.decisao)
    && (!f.severidade || i.achados.some((a) => a.severidade === f.severidade)) && (!f.codigo || i.achados.some((a) => a.codigo === f.codigo))
    && tem(i.placa, f.veiculo) && tem(i.posto, f.posto) && tem(i.motorista, f.motorista)
    && (f.scoreMin == null || i.score >= f.scoreMin) && (f.scoreMax == null || i.score <= f.scoreMax)
    && (!f.abertos || SITUACOES_ABERTAS.has(situacao(i))));
}

const csvCel = (v: unknown) => { const s0 = v == null ? "" : String(v); const s = typeof v === "string" && /^[=+\-@\t\r]/.test(s0) ? `'${s0}` : s0; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function filaCsv(l: ItemFila[], agora = Date.now()) {
  const cab = ["data", "placa", "motorista", "posto", "litros", "preco_litro", "referencia", "desvio_pct", "score", "classe_risco", "decisao", "situacao", "sla_restante_h", "achados"];
  const linhas = l.map((i) => [i.data, i.placa, i.motorista, i.posto, i.litros, i.preco_litro, i.referencia, i.desvio_pct, i.score, i.classe_risco, i.decisao, situacao(i), slaRestanteHoras(i.avaliado_em, i.prazo_sla_horas, agora), i.achados.map((a) => a.codigo).join(",")]);
  return [cab, ...linhas].map((r) => r.map(csvCel).join(";")).join("\n");
}

// ---- Calibração automática (aprendizado com as decisões humanas) ----
export const CALIBRACAO = { amostra_min: 20, taxa_baixar: 0.9, taxa_subir: 0.3, fator_baixar: 0.8, fator_subir: 1.2, piso: 0.5, teto: 1.5, carencia_dias: 7 };
export interface AmostraCodigo { codigo: string; pontos_atual: number; pontos_padrao: number; bloqueio_duro: boolean; aprovados: number; reprovados: number; ultima_calibracao: string | null }
export interface Ajuste { codigo: string; pontos_antes: number; pontos_depois: number; amostra_n: number; taxa_aprovacao: number; motivo: string }

/** Alerta quase sempre aprovado pelos analistas perde peso; quase sempre reprovado ganha. Limites: metade a 1,5× do padrão; nunca bloqueio duro; carência de 7 dias. */
export function calibrar(amostras: AmostraCodigo[], agora = Date.now(), c = CALIBRACAO): Ajuste[] {
  const out: Ajuste[] = [];
  for (const a of amostras) {
    const n = a.aprovados + a.reprovados;
    if (a.bloqueio_duro || n < c.amostra_min || a.pontos_padrao <= 0) continue;
    if (a.ultima_calibracao && agora - new Date(a.ultima_calibracao).getTime() < c.carencia_dias * 86_400_000) continue;
    const taxa = Math.round((a.aprovados / n) * 10000) / 10000;
    let novo = a.pontos_atual, motivo = "";
    if (taxa >= c.taxa_baixar) { novo = Math.max(Math.ceil(a.pontos_padrao * c.piso), Math.round(a.pontos_atual * c.fator_baixar)); motivo = `${Math.round(taxa * 100)}% de ${n} casos aprovados pelos analistas`; }
    else if (taxa <= c.taxa_subir) { novo = Math.min(100, Math.floor(a.pontos_padrao * c.teto), Math.round(a.pontos_atual * c.fator_subir)); motivo = `${Math.round((1 - taxa) * 100)}% de ${n} casos reprovados pelos analistas`; }
    if (novo !== a.pontos_atual) out.push({ codigo: a.codigo, pontos_antes: a.pontos_atual, pontos_depois: novo, amostra_n: n, taxa_aprovacao: taxa, motivo });
  }
  return out;
}
