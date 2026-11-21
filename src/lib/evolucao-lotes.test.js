import { describe, it, expect } from "vitest";
import { evolucaoLotes, periodoDe } from "./evolucao-lotes";
const e = (created_at, lote_id, sha, acao, extra = {}) => ({ created_at, lote_id, arquivo_sha256: sha, acao, measurement_id: null, divergencias: [], ...extra });
describe("evolução dos lotes", () => {
  it("usa o fuso de Brasília", () => { expect(periodoDe("2026-11-01T02:00:00Z", "mes")).toBe("2026-10"); expect(periodoDe("2026-11-21T13:00:00Z", "semana")).toBe("2026-11-16"); });
  it("conta sem repetir", () => {
    const r = evolucaoLotes([
      e("2026-11-10T12:00:00Z", "L1", "a", "identificado"), e("2026-11-10T12:00:00Z", "L1", "a", "identificado"),
      e("2026-11-10T12:00:00Z", "L1", "b", "identificado"),
      e("2026-11-10T12:01:00Z", "L1", "a", "conferido", { divergencias: [{ severidade: "alerta", mensagem: "x" }, { severidade: "info", mensagem: "i" }] }),
      e("2026-11-10T12:02:00Z", "L1", "a", "conferido", { divergencias: [{ severidade: "alerta", mensagem: "x" }] }),
      e("2026-11-10T12:03:00Z", "L1", "a", "arquivado", { measurement_id: "M1" }), e("2026-11-10T12:03:00Z", "L1", "b", "arquivado", { measurement_id: "M1" }),
      e("2026-11-10T12:04:00Z", "L1", "a", "lancado", { measurement_id: "M1" }),
      e("2026-12-02T12:00:00Z", "L2", "a", "identificado"),
    ], "mes");
    expect(r).toEqual([
      { periodo: "2026-11", lotes: 1, documentos: 2, divergencias: 1, arquivadas: 1, lancadas: 1 },
      { periodo: "2026-12", lotes: 1, documentos: 1, divergencias: 0, arquivadas: 0, lancadas: 0 },
    ]);
  });
});
