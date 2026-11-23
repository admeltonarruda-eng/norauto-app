import { describe, it, expect } from "vitest";
import { avaliar, bandaDinamica, caudaBinomial, type Features } from "./avaliacao";

const base = (o: Partial<Features["abastecimento"]> = {}, f: Partial<Features> = {}): Features => ({
  abastecimento: { id: "a", data: "2026-11-18", hora: "10:00", litros: 50, valor_total: 325, preco_litro: 6.5, preco_informado: true, desconto: 0, produto: "Diesel S10", km: 10500, horimetro: null, posto_id: "p", veiculo_id: "v", motorista: "J", autorizado_fora_janela: false, lat: null, lng: null, ...o },
  veiculo: { status: "ativo", capacidade_tanque_l: 80, consumo_homologado_km_l: 10, combustivel_padrao: "Diesel", kml_mediana_historica: null },
  anterior: { data: "2026-11-15", km: 10000, horimetro: null }, mesmo_dia: [], alcada_min: null, posto_geo: null,
  referencia: { engine_version: "x", nivel: "posto_30d", nivel_nome: "posto", preco: 6.5, mediana: 6.5, mad: 0.05, p10: 6.4, p90: 6.6, amostra_n: 10, fonte: "sistema", tentativas: [] },
  volatilidade_semana: 0, motorista: null, posto_precos: null, ...f,
});
const codigos = (f: Features) => avaliar(f).achados.map((a) => a.codigo);

describe("motor de avaliação", () => {
  it("abastecimento normal é aprovado", () => { const r = avaliar(base()); expect(r.decisao).toBe("aprovado"); expect(r.score).toBe(0); });
  it("litros acima do tanque × 1,05 é bloqueio duro", () => {
    expect(avaliar(base({ litros: 84.1, valor_total: 546.65 })).decisao).toBe("bloqueado");
    expect(codigos(base({ litros: 84, valor_total: 546 }))).not.toContain("FIS_LITROS_TANQUE");
  });
  it("odômetro que regride é bloqueio duro", () => { const r = avaliar(base({ km: 9990 })); expect(r.decisao).toBe("bloqueado"); expect(codigos(base({ km: 9990 }))).toContain("FIS_KM_REGRESSAO"); });
  it("valor total com tolerância de 0,02", () => {
    expect(codigos(base({ valor_total: 325.02 }))).not.toContain("INT_VALOR_INCOMPATIVEL");
    expect(codigos(base({ valor_total: 325.03 }))).toContain("INT_VALOR_INCOMPATIVEL");
  });
  it("banda dinâmica k = clamp(0,05 × (1 + vol), 0,04, 0,12)", () => {
    expect(bandaDinamica(6, 0).k).toBe(0.05);
    expect(bandaDinamica(6, 5).k).toBe(0.12);
    const b = bandaDinamica(6, 0); expect(b.teto_alerta).toBe(6.3); expect(b.teto_bloqueio).toBe(6.9); expect(b.piso_alerta).toBe(5.7);
  });
  it("detecta preço acima dos tetos e erro de ordem de grandeza", () => {
    expect(codigos(base({ preco_litro: 6.9, valor_total: 345 }))).toContain("ECO_ACIMA_ALERTA");
    expect(codigos(base({ preco_litro: 7.6, valor_total: 380 }))).toContain("ECO_ACIMA_BLOQUEIO");
    expect(codigos(base({ preco_litro: 65, valor_total: 3250 }))).toContain("ECO_ORDEM_GRANDEZA");
  });
  it("fracionamento: mais de 2 lançamentos no dia abaixo da alçada", () => {
    const f = base({ valor_total: 325 }, { alcada_min: 500, mesmo_dia: [{ id: "b", km: 10400, valor_total: 300 }, { id: "c", km: 10450, valor_total: 200 }] });
    expect(codigos(f)).toContain("TMP_FRACIONAMENTO");
  });
  it("fim de semana sem autorização gera achado", () => { expect(codigos(base({ data: "2026-11-21" }))).toContain("TMP_FORA_JANELA"); });
  it("score limitado a 100", () => { expect(avaliar(base({ km: 9990, litros: 200, valor_total: 13000, preco_litro: 65 })).score).toBe(100); });
  it("cauda binomial", () => { expect(caudaBinomial(0, 10, 0.05)).toBeCloseTo(1); expect(caudaBinomial(5, 10, 0.05)).toBeLessThan(0.001); });
});

import { produtoCompativel as _pc } from "../tipo-combustivel";
describe("produto × tipo do veículo (aval-1.3.0)", () => {
  it("Flex com gasolina ou etanol não acusa; diesel em Flex acusa", () => {
    expect(_pc("Flex", "GASOLINA")).toBe(true);
    expect(_pc("Flex", "ETANOL")).toBe(true);
    expect(_pc("Flex", "DIESEL")).toBe(false);
    expect(_pc("Diesel S10", "GASOLINA")).toBe(false);
  });
});

describe("produto incompatível é só aviso até aprovação", () => {
  it("gasolina em veículo diesel aparece com 0 ponto e mantém aprovado", () => {
    const f = base(); f.abastecimento.produto = "GASOLINA";
    const r = avaliar(f);
    const x = r.achados.find((a) => a.codigo === "INT_PRODUTO_INCOMPATIVEL");
    expect(x?.informativo).toBe(true);
    expect(x?.pontos).toBe(0);
    expect(r.score).toBe(0);
  });
});
