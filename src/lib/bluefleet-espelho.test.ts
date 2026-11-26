import { describe, expect, it } from "vitest";
import { mapear, resumoTitulos, placaNorm } from "./bluefleet-espelho";

describe("espelho Blue Fleet", () => {
  it("placa sem hífen", () => expect(placaNorm("tvz-3c14")).toBe("TVZ3C14"));
  it("título mapeia valor, data e realizado", () => {
    const l = mapear("titulo", { financialEntryId: 9, expectedValue: 150.5, expectedDate: "2026-12-01T00:00:00", performed: false });
    expect(l).toMatchObject({ externo_id: "9", valor: 150.5, data_ref: "2026-12-01", realizado: false });
  });
  it("sem id é descartado", () => expect(mapear("fatura", {})).toBeNull());
  it("resumo separa vencido, a vencer e realizado", () => {
    const r = resumoTitulos([
      { valor: 100, data_ref: "2026-11-20", realizado: false },
      { valor: 50, data_ref: "2026-11-30", realizado: false },
      { valor: 30, data_ref: "2026-12-20", realizado: false },
      { valor: 70, data_ref: "2026-11-01", realizado: true },
    ], "2026-11-26");
    expect(r).toEqual({ vencido: 100, aVencer: 80, realizado: 70, qtdVencidos: 1, qtdProx7: 1 });
  });
});
