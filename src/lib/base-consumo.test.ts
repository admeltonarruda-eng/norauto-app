import { describe, expect, it } from "vitest";
import { soCombustivel } from "./base-consumo";
describe("soCombustivel", () => {
  it("mantém diesel, gasolina, etanol e sem produto; tira arla, aditivo e óleo", () => {
    const l = ["DIESEL S10", "GASOLINA COMUM", "ETANOL", null, "ARLA 32", "ADITIVO", "OLEO LUBRIFICANTE 15W40"].map((combustivel) => ({ combustivel }));
    expect(soCombustivel(l).map((x) => x.combustivel)).toEqual(["DIESEL S10", "GASOLINA COMUM", "ETANOL", null]);
  });
});

describe("lançamento duvidoso confirmado", () => {
  it("fica fora até ser confirmado e volta após 'está certo'", () => {
    const l = [{ id: "x", combustivel: null, litros: 151.1, valor_total: 1.09 }];
    expect(soCombustivel(l)).toHaveLength(0);
    expect(soCombustivel(l, new Set(["x"]))).toHaveLength(1);
  });
});
