import { describe, it, expect } from "vitest";
import { condutorNaData, marcoPrazoMulta } from "./multas";
describe("multas", () => {
  it("condutor pela escala vigente na data", () => {
    expect(condutorNaData("ABC-1D23", "2026-11-10T08:00:00Z", [{ placa: "ABC1D23", motorista: "João", inicio: "2026-11-01", fim: null }], [])).toEqual({ nome: "João", origem: "escala" });
  });
  it("duas escalas na data = não escolhe", () => {
    const e = [{ placa: "A", motorista: "João", inicio: null, fim: null }, { placa: "A", motorista: "Ana", inicio: null, fim: null }];
    expect(condutorNaData("A", "2026-11-10", e, [{ placa: "A", data: "2026-11-10", motorista: "Ana" }])).toBeNull();
  });
  it("sem escala, usa abastecimento do mesmo dia", () => {
    expect(condutorNaData("A", "2026-11-10T15:00:00Z", [], [{ placa: "A", data: "2026-11-10", motorista: "Ana" }])).toEqual({ nome: "Ana", origem: "abastecimento" });
  });
  it("prazo D-5, D-2 e vencido", () => {
    expect(marcoPrazoMulta("2026-11-28", "2026-11-23").marco).toBe("D-5");
    expect(marcoPrazoMulta("2026-11-29", "2026-11-23").marco).toBe("ok");
    expect(marcoPrazoMulta("2026-11-25", "2026-11-23").marco).toBe("D-2");
    expect(marcoPrazoMulta("2026-11-22", "2026-11-23").marco).toBe("vencido");
    expect(marcoPrazoMulta("2026-11-22", "2026-11-23", "paga").marco).toBe("ok");
  });
});
