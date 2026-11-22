// Ciclo de aprendizado (browser-safe): estatísticas de calibração por achado e suíte de regressão.
import { avaliar, type Achado, type Decisao, type Features, type ItemCatalogo } from "./avaliacao";
import type { Rotulo } from "./decisao";

export const LIMITE_DISPARO = 0.15;
export const DIAS_SEM_DISPARO = 180;
/** Rótulos que confirmam que o alerta acertou (o resto conta como alarme falso para a precisão). */
export const ROTULOS_ACERTO: ReadonlySet<string> = new Set<Rotulo>(["fraude_confirmada", "erro_de_lancamento"]);

export interface AvaliacaoBase { id: string; achados: Achado[]; created_at: string }
export interface EstatCodigo {
  codigo: string; nome: string; pontos: number; bloqueio_duro: boolean; disparos: number; taxa_disparo: number | null;
  rotulados: number; precisao: number | null; pontos_medios: number | null; ultimo_disparo: string | null; ultima_alteracao: string | null;
  dispara_demais: boolean; sem_disparo_6m: boolean;
}
export function estatisticasCalibracao(cat: Pick<ItemCatalogo, "codigo" | "nome" | "pontos" | "bloqueio_duro">[], avs: AvaliacaoBase[], rotulos: Map<string, string>, alteracoes: Map<string, string>, agora = Date.now()): EstatCodigo[] {
  const total = avs.length;
  return cat.map((c) => {
    let disparos = 0, rot = 0, acertos = 0, pts = 0, ultimo: string | null = null;
    for (const a of avs) {
      const h = a.achados.filter((x) => x.codigo === c.codigo); if (!h.length) continue;
      disparos++; pts += Math.max(...h.map((x) => x.pontos)); if (!ultimo || a.created_at > ultimo) ultimo = a.created_at;
      const r = rotulos.get(a.id); if (r) { rot++; if (ROTULOS_ACERTO.has(r)) acertos++; }
    }
    const taxa = total ? disparos / total : null;
    return {
      codigo: c.codigo, nome: c.nome, pontos: c.pontos, bloqueio_duro: c.bloqueio_duro, disparos, taxa_disparo: taxa, rotulados: rot,
      precisao: rot ? acertos / rot : null, pontos_medios: disparos ? Math.round((pts / disparos) * 10) / 10 : null,
      ultimo_disparo: ultimo, ultima_alteracao: alteracoes.get(c.codigo) ?? null,
      dispara_demais: taxa != null && taxa > LIMITE_DISPARO,
      sem_disparo_6m: total > 0 && (!ultimo || agora - Date.parse(ultimo) > DIAS_SEM_DISPARO * 864e5),
    };
  });
}

export interface CasoRegressao { id: string; decisao_esperada: Decisao; features: Features; rotulo: string }
export interface ResultadoCaso { caso_id: string; esperado: Decisao; atual: Decisao; proposta: Decisao | null; anterior: Decisao | null; mudou: boolean }
/** Roda cada caso no catálogo atual (e no proposto, se houver). "Mudou" = proposta ≠ atual; sem proposta, atual ≠ última execução. */
export function rodarSuite(casos: CasoRegressao[], atual: readonly ItemCatalogo[], proposto: readonly ItemCatalogo[] | null, anterior: Map<string, Decisao>) {
  const resultados: ResultadoCaso[] = casos.map((c) => {
    const a = avaliar(c.features, atual).decisao;
    const p = proposto ? avaliar(c.features, proposto).decisao : null;
    const ant = anterior.get(c.id) ?? null;
    return { caso_id: c.id, esperado: c.decisao_esperada, atual: a, proposta: p, anterior: ant, mudou: p ? p !== a : ant != null && ant !== a };
  });
  return {
    resultados, total: resultados.length, mudaram: resultados.filter((r) => r.mudou).length,
    acertos_atual: resultados.filter((r) => r.atual === r.esperado).length,
    acertos_proposta: proposto ? resultados.filter((r) => r.proposta === r.esperado).length : null,
  };
}
export const comPontos = (cat: readonly ItemCatalogo[], codigo: string, pontos: number) => cat.map((c) => (c.codigo === codigo ? { ...c, pontos } : c));
