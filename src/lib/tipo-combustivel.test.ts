import { describe, it, expect } from "vitest";
import { normTipoCombustivel, tipoPeloHistorico, produtoCompativel } from "./tipo-combustivel";
describe("tipo de combustível", () => {
  it("normaliza texto livre", () => {
    expect(normTipoCombustivel("diesel")).toBe("Diesel S10");
    expect(normTipoCombustivel("Diesel S-500")).toBe("Diesel S500");
    expect(normTipoCombustivel("eletricidade")).toBe("Elétrico 100%");
    expect(normTipoCombustivel("Flex aditivada")).toBe("Flex aditivada");
  });
  it("aprende do histórico ignorando Arla", () => {
    expect(tipoPeloHistorico(["DIESEL", "ARLA", "DIESEL", "DIESEL"]).tipo).toBe("Diesel S10");
    expect(tipoPeloHistorico(["GASOLINA", "ETANOL", "GASOLINA"]).tipo).toBe("Flex");
    expect(tipoPeloHistorico(["DIESEL", "GASOLINA"]).tipo).toBeNull();
    expect(tipoPeloHistorico(["DIESEL", "DIESEL", "GASOLINA", "GASOLINA"]).tipo).toBeNull();
  });
  it("confere produto × veículo", () => {
    expect(produtoCompativel("Diesel S500", "GASOLINA")).toBe(false);
    expect(produtoCompativel("Flex", "ETANOL")).toBe(true);
    expect(produtoCompativel("Diesel S10", "ARLA")).toBeNull();
  });
});
