import { describe, it, expect } from "vitest";
import { dentroDoPrazo, validarJustificativa } from "./justificativa";
describe("justificativa de ponto", () => {
  it("prazo de 3 dias depois do dia", () => {
    expect(dentroDoPrazo("2026-11-20", "2026-11-23")).toBe(true);
    expect(dentroDoPrazo("2026-11-19", "2026-11-23")).toBe(false);
    expect(dentroDoPrazo("2026-11-24", "2026-11-23")).toBe(false);
  });
  it("marcação errada exige horário; falta não", () => {
    const base = { data: "2026-11-22", horarios: [], motivo: "Relógio estava sem energia" };
    expect(validarJustificativa({ ...base, tipo: "marcacao_errada" }, "2026-11-23")).toContain("Informe o horário correto de entrada e saída.");
    expect(validarJustificativa({ ...base, tipo: "falta" }, "2026-11-23")).toEqual([]);
  });
});
