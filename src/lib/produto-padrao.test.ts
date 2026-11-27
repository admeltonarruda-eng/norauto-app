import { describe, it, expect } from "vitest";
import { produtoPadrao } from "./produto-padrao";
describe("produtoPadrao", () => {
  it("padroniza nomes do fornecedor", () => {
    expect(produtoPadrao("OLEO DIESEL B S10.")).toBe("Diesel S10");
    expect(produtoPadrao("DIESEL S-500")).toBe("Diesel S500");
    expect(produtoPadrao("ARLA 32 ESTRADA - 20")).toBe("Arla 32");
    expect(produtoPadrao("GASOLINA COMUM")).toBe("Gasolina");
    expect(produtoPadrao("ETANOL")).toBe("Álcool");
    expect(produtoPadrao("MAX2 TURBO 15W40")).toBe("Óleos e aditivos");
    expect(produtoPadrao("")).toBeNull();
  });
});

it("ONU 1202, OLEO DIESEL é Diesel S10", () => {
  expect(produtoPadrao("ONU 1202, OLEO DIESEL, (CLASSE 3), GE III")).toBe("Diesel S10");
  expect(produtoPadrao("ONU 1202 OLEO DIESEL S500")).toBe("Diesel S500");
});
