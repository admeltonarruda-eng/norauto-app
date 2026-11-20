import { describe, expect, it } from "vitest";
import { janelaAnterior, variacao } from "./comparacao";
describe("comparação de indicadores", () => {
  it("janela anterior tem a mesma duração", () => {
    expect(janelaAnterior("2026-10", "2026-12")).toEqual({ de: "2026-07", ate: "2026-09" });
    expect(janelaAnterior("2026-01", "2026-01")).toEqual({ de: "2025-12", ate: "2025-12" });
  });
  it("sem base não inventa referência", () => {
    expect(variacao(10, null)).toBeNull();
    expect(variacao(10, 7)).toBe(3);
    expect(janelaAnterior("2026-12", "2026-10")).toBeNull();
  });
});
import { janelaAnteriorDias, mesmoPeriodoAnoAnterior, cobre } from "./comparacao";
describe("janelas por dia e ano", () => {
  it("dias anteriores com mesma duração", () => {
    expect(janelaAnteriorDias("2026-11-01", "2026-11-10")).toEqual({ de: "2026-10-22", ate: "2026-10-31" });
  });
  it("mesmo período do ano anterior", () => {
    expect(mesmoPeriodoAnoAnterior("2026-11-20")).toEqual({ de: "2025-01-01", ate: "2025-11-20" });
  });
  it("sem dados cobrindo a janela anterior não há base", () => {
    expect(cobre("2026-01-02", { de: "2025-01-01" })).toBe(false);
    expect(cobre("2024-12-31", { de: "2025-01-01" })).toBe(true);
  });
});
