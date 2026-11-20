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
