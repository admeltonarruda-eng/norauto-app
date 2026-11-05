import { describe, expect, test } from "bun:test";
import { preverPlano, planosParaOs, preverVeiculo, planoAplica } from "./manutencao";

const P = (codigo, intervalo_km, extra = {}) => ({ codigo, nome: codigo, intervalo_km, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true, ...extra });
const MA = P("MA", 10000, { unica_vez: true, condicao: "zero_km" });
const M1 = P("M1", 25000);
const M2 = P("M2", 75000, { abre_junto_com: "M1" });
const ZF = P("ZF", 100000, { condicao: "cambio_zf" });
const V = (extra = {}) => ({ km_inicial: 0, km_atual: 0, zero_km: true, cambio: "mineral", acessibilidade: false, padrao_cattani: false, ...extra });

describe("plano de manutenção", () => {
  test("MA roda uma única vez aos 10.000 km no veículo 0 km", () => {
    expect(preverPlano(MA, V({ km_atual: 9500 }), []).proximoKm).toBe(10000);
    const feito = [{ status: "concluida", km_fechamento: 10100, planos: ["MA"] }];
    expect(preverPlano(MA, V({ km_atual: 30000 }), feito).situacao).toBe("concluido");
  });
  test("MA não se aplica a veículo usado", () => {
    expect(planoAplica(MA, V({ zero_km: false }))).toBe(false);
  });
  test("M1 a cada 25.000 km a partir da última execução", () => {
    const h = [{ status: "concluida", km_fechamento: 25300, planos: ["M1"] }];
    expect(preverPlano(M1, V({ km_atual: 40000 }), h).proximoKm).toBe(50300);
  });
  test("sem histórico, próximo múltiplo acima do km de entrada", () => {
    expect(preverPlano(M2, V({ km_inicial: 80000, km_atual: 80000 }), []).proximoKm).toBe(150000);
  });
  test("vencido quando passa do km; próximo dentro de 2.000 km", () => {
    expect(preverPlano(M1, V({ km_atual: 25001 }), []).situacao).toBe("vencido");
    expect(preverPlano(M1, V({ km_atual: 23500 }), []).situacao).toBe("proximo");
    expect(preverPlano(M1, V({ km_atual: 20000 }), []).situacao).toBe("em_dia");
  });
  test("O.S. cancelada não conta como execução", () => {
    const h = [{ status: "cancelada", km_fechamento: 25000, planos: ["M1"] }];
    expect(preverPlano(M1, V({ km_atual: 26000 }), h).situacao).toBe("vencido");
  });
  test("aos 75.000 km M2 abre na mesma O.S. do M1", () => {
    const h = [{ status: "concluida", km_fechamento: 50000, planos: ["M1"] }];
    const prev = preverVeiculo([M1, M2], V({ km_atual: 74500 }), h);
    expect(planosParaOs([M1, M2], prev)).toEqual(["M1", "M2"]);
  });
  test("ZF só para câmbio ZF", () => {
    expect(preverVeiculo([ZF], V({ cambio: "mineral" }), []).length).toBe(0);
    expect(preverVeiculo([ZF], V({ cambio: "zf" }), []).length).toBe(1);
  });
  for (const [codigo, km] of [["CTT25", 25000], ["CTT1500", 1500], ["LUB5", 5000], ["LUBMIC", 20000], ["M1MIC", 25000], ["M2MIC", 75000], ["LAMIC", 45000]]) {
    test(`${codigo}: intervalo recebido de ${km} km, inativo não gera previsão`, () => {
      const plano = P(codigo, km, { ativo: false });
      expect(preverVeiculo([plano], V({ km_atual: 100000 }), [])).toEqual([]);
      expect(preverPlano({ ...plano, ativo: true }, V(), []).proximoKm).toBe(km);
    });
  }
});
