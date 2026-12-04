import { describe, expect, it } from "vitest";
import { errosLancamento } from "./qr-frota";
const ok = { data: "2026-12-04", litros: 50, valor: 310, km: 45000, fotos: { bomba: "u/a", hodometro: "u/b", cupom: "u/c" } };
describe("A5 — validação básica, decisão contextual exclusiva do servidor", () => {
  it.each([null, 44000, 45000, 46000, 900000])("não replica último válido/limite/salto com km atual %s", (atual) => {
    expect(errosLancamento(ok, atual, "2026-12-04")).toEqual([]);
  });
  for (const campo of ["litros", "valor", "km"] as const) {
    it.each([null, NaN, Infinity, -Infinity, 0, -1])(`recusa ${campo} inválido %s`, (valor) => {
      expect(errosLancamento({ ...ok, [campo]: valor }, null, "2026-12-04").length).toBeGreaterThan(0);
    });
  }
  it.each([1.5, 2147483648])("km deve caber no integer SQL e ser inteiro: %s", (km) => {
    expect(errosLancamento({ ...ok, km }, null, "2026-12-04")).toContain("Informe o km do hodômetro.");
  });
  it("fronteira dos litros mantém básico", () => {
    expect(errosLancamento({ ...ok, litros: 2000 }, null, "2026-12-04")).toEqual([]);
    expect(errosLancamento({ ...ok, litros: 2001 }, null, "2026-12-04").length).toBe(1);
  });
  it.each(["2026-02-30", "2026-12-05", "2026-11-30", "", "inválida"])("rejeita data %s", (data) => {
    expect(errosLancamento({ ...ok, data }, null, "2026-12-04").length).toBeGreaterThan(0);
  });
  it.each(["bomba", "hodometro", "cupom"] as const)("exige foto %s", (tipo) => {
    expect(errosLancamento({ ...ok, fotos: { ...ok.fotos, [tipo]: "" } }, null, "2026-12-04").length).toBe(1);
  });
});
