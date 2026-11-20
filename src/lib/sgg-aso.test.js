import { test, expect } from "vitest";
import { situacaoAso } from "./sgg-aso";
const d = (emissao, validade, resultado = "Apto") => ({ tipo: "aso", emissao, validade, resultado, created_at: emissao });
test("ASO vencido, a vencer em 30 dias e em dia", () => {
  expect(situacaoAso([d("2025-01-10", "2026-01-10")], "2026-02-01").situacao).toBe("vencido");
  expect(situacaoAso([d("2025-02-20", "2026-02-20")], "2026-02-01").situacao).toBe("a_vencer");
  expect(situacaoAso([d("2025-12-01", "2026-12-01")], "2026-02-01").situacao).toBe("em_dia");
});
test("o ASO mais recente vale e inapto pesa mais que a data", () => {
  expect(situacaoAso([d("2024-01-01", "2025-01-01"), d("2026-01-05", "2027-01-05", "Inapto")], "2026-02-01").situacao).toBe("inapto");
  expect(situacaoAso([], "2026-02-01").situacao).toBe("faltando");
});
