import { describe, it, expect } from "vitest";
import { cards, histogramaScore, rankingVeiculos, topAchados, type LinhaPainel } from "./painel";
const L = (o: Partial<LinhaPainel>): LinhaPainel => ({ abastecimento_id: "x", data: "2026-11-01", filial_id: null, placa: "AAA1", motorista: null, posto: "P", produto: "Diesel", litros: 10, valor_total: 65, preco_litro: 6.5, referencia: 6.5, score: 0, decisao: "aprovado", avaliado_em: null, achados: [], decisao_final: null, decidido_em: null, ...o });
describe("painel", () => {
  it("falso positivo = retidos/bloqueados aprovados pelo analista ÷ julgados", () => {
    const c = cards([L({ decisao: "retido", decisao_final: "aprovar" }), L({ decisao: "bloqueado", decisao_final: "rejeitar" }), L({ decisao: "retido" }), L({})]);
    expect(c.falso_positivo).toBe(0.5); expect(c.taxa_retencao).toBe(0.5); expect(c.taxa_bloqueio).toBe(0.25);
  });
  it("sem julgados, falso positivo é '—' (null), nunca zero", () => { expect(cards([L({})]).falso_positivo).toBeNull(); expect(cards([]).preco_medio).toBeNull(); });
  it("tempo médio de fila em horas", () => { expect(cards([L({ avaliado_em: "2026-11-01T00:00:00Z", decidido_em: "2026-11-01T06:00:00Z" })]).tempo_fila_h).toBe(6); });
  it("histograma em faixas de 10; 100 entra na última", () => { const h = histogramaScore([L({ score: 100 }), L({ score: 9 })]); expect(h[9]!.n).toBe(1); expect(h[0]!.n).toBe(1); });
  it("top achados conta 1 por lançamento", () => { expect(topAchados([L({ achados: [{ codigo: "A" }, { codigo: "A" }] as never })])).toEqual([{ codigo: "A", qtd: 1 }]); });
  it("ranking de veículos só considera quedas", () => { expect(rankingVeiculos([L({ achados: [{ codigo: "FIS_KML_DESVIO", observado: 2, esperado: 4 }, { codigo: "FIS_KML_DESVIO", observado: 6, esperado: 4 }] as never })])[0]).toEqual({ placa: "AAA1", queda_media: -0.5, ocorrencias: 1 }); });
});
