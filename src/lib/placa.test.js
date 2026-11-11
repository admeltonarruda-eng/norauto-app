import { describe, expect, test } from "bun:test";
import { buscaTemPlaca, normPlaca, placaCorrigida, placaValida, placasParecidas } from "./placa";

describe("placa no padrão único", () => {
  test("remove hífen, espaço e minúsculas", () => {
    expect(normPlaca("snj-5j53")).toBe("SNJ5J53");
    expect(normPlaca(" TWQ 2I35 ")).toBe("TWQ2I35");
  });
  test("valida placa antiga e Mercosul", () => {
    expect(placaValida("ABC-1234")).toBe(true);
    expect(placaValida("TVQ8B54")).toBe(true);
    expect(placaValida("SEM PLACA")).toBe(false);
  });
  test("busca com ou sem hífen encontra a placa", () => {
    expect(buscaTemPlaca("SNJ5J53", "SNJ-5J")).toBe(true);
    expect(buscaTemPlaca("SNJ5J53", "XYZ")).toBe(false);
  });
  test("correção cadastrada troca a placa; sem correção fica normalizada", () => {
    const c = new Map([["TVQ8B54", "TVQ8B59"], ["OLEO", null]]);
    expect(placaCorrigida("TVQ-8B54", c)).toBe("TVQ8B59");
    expect(placaCorrigida("OLEO", c)).toBe("OLEO");
    expect(placaCorrigida("ABC-1234", c)).toBe("ABC1234");
  });
  test("sugere placa da frota com 1 caractere diferente, priorizando ativos", () => {
    const frota = [{ placa: "TVQ8B59", ativo: true }, { placa: "SNI5J53", ativo: true }, { placa: "AAA0000", ativo: true }];
    expect(placasParecidas("TVQ-8B54", frota).map((v) => v.placa)).toEqual(["TVQ8B59"]);
    expect(placasParecidas("SNJ5J53", frota).map((v) => v.placa)).toEqual(["SNI5J53"]);
    expect(placasParecidas("MOBI/POLO", frota)).toEqual([]);
  });
});
