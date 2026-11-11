import { describe, expect, test } from "bun:test";
import { periodoDe, periodosDoMes, precoMedioDe, precosMedios, produtoPreco } from "./preco-medio";

describe("preço médio por produto", () => {
  test("média ponderada por litros, separada por produto", () => {
    const r = precosMedios([
      { combustivel: "DIESEL", litros: 100, valor_total: 700 },
      { combustivel: "Óleo Diesel S-10", litros: 300, valor_total: 2400 },
      { combustivel: "GASOLINA", litros: 40, valor_total: 280 },
      { combustivel: "ARLA 32", litros: 20, valor_total: 100 },
    ]);
    const diesel = r.find((p) => p.produto === "Diesel S10");
    expect(diesel.media).toBe(7.75); // 3100 / 400, não a média simples 7,50
    expect(diesel.lancamentos).toBe(2);
    expect(diesel.menor).toBe(7);
    expect(diesel.maior).toBe(8);
    expect(r.find((p) => p.produto === "Gasolina comum").media).toBe(7);
    expect(r.find((p) => p.produto === "Arla 32").media).toBe(5);
  });
  test("Arla, S500, aditivos e erros de digitação ficam no produto certo", () => {
    expect(produtoPreco("ARLAR")).toBe("Arla 32");
    expect(produtoPreco("DIESEL S500")).toBe("Diesel S500");
    expect(produtoPreco("DIESL")).toBe("Diesel S10");
    expect(produtoPreco("SUPER ADITIVO DULUB")).toBe("Aditivos e outros");
    expect(produtoPreco("MAX2 TURBO 15W40")).toBe("Aditivos e outros");
    expect(produtoPreco("GASOLINA ADITIVADA")).toBe("Gasolina aditivada");
  });
  test("lançamento sem litros não entra na média", () => {
    expect(precoMedioDe([{ combustivel: "DIESEL", litros: 0, valor_total: 50 }, { combustivel: "DIESEL", litros: 10, valor_total: 74 }], "Diesel S10")).toBe(7.4);
  });
});

describe("períodos de fechamento", () => {
  test("semanal vai de segunda a domingo", () => {
    const p = periodoDe("semanal", "2026-11-11"); // quarta-feira
    expect(p.inicio).toBe("2026-11-09");
    expect(p.fim).toBe("2026-11-15");
  });
  test("quinzenal: 1 a 15 e 16 ao fim do mês", () => {
    expect(periodosDoMes("quinzenal", "2026-02").map((p) => [p.inicio, p.fim])).toEqual([["2026-02-01", "2026-02-15"], ["2026-02-16", "2026-02-28"]]);
  });
  test("mensal sem dia de corte é o mês cheio", () => {
    expect(periodoDe("mensal", "2026-10-31")).toMatchObject({ inicio: "2026-10-01", fim: "2026-10-31" });
  });
  test("mensal com corte no dia 25: 26 do mês anterior até 25", () => {
    expect(periodoDe("mensal", "2026-11-10", 25)).toMatchObject({ inicio: "2026-10-26", fim: "2026-11-25" });
    expect(periodoDe("mensal", "2026-11-28", 25)).toMatchObject({ inicio: "2026-11-26", fim: "2026-12-25" });
  });
  test("semanas do mês são as que fecham dentro dele", () => {
    const s = periodosDoMes("semanal", "2026-11");
    expect(s[0].fim).toBe("2026-11-01");
    expect(s.every((p) => p.fim.startsWith("2026-11"))).toBe(true);
  });
});
