import { describe, it, expect } from "vitest";
import { priorizarPendentes } from "./cupom-pendentes";
describe("priorizarPendentes", () => {
  it("divergente vem antes da fila, e entre iguais o mais antigo primeiro", () => {
    const ag = Date.parse("2026-11-23T12:00:00Z");
    const r = priorizarPendentes([
      { id: "f", placa: null, data: null, status: "fila", desde: "2026-11-01T00:00:00Z" },
      { id: "d1", placa: null, data: null, status: "divergente", desde: "2026-11-23T10:00:00Z" },
      { id: "d2", placa: null, data: null, status: "divergente", desde: "2026-11-22T10:00:00Z" },
      { id: "ok", placa: null, data: null, status: "confere", desde: null },
    ], ag);
    expect(r.map((x) => x.id)).toEqual(["d2", "d1", "f"]);
  });
});
