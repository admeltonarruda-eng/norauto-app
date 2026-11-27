import { test, expect } from "vitest";
import { situacaoAso, agendamentoAso } from "./sgg-aso";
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
test("datas Artemyn da imagem mantêm os vencimentos e não inferem resultado médico", () => {
  const aso = d("2025-12-12", "2026-12-12", null);
  const estado = situacaoAso([aso], "2026-11-27");
  expect(estado.situacao).toBe("a_vencer");
  expect(estado.dias).toBe(15);
  expect(estado.ultimo.resultado).toBeNull();
  expect(estado.ultimo.validade).toBe("2026-12-12");
});
test("Tiago em 15/12/2026 é agendamento e não ASO realizado", () => {
  const agendado = { ...d("2026-12-15", null, null), tipo: "aso_agendado" };
  expect(agendamentoAso([agendado]).emissao).toBe("2026-12-15");
  expect(situacaoAso([agendado], "2026-11-27").situacao).toBe("faltando");
  expect(situacaoAso([agendado], "2026-12-16").situacao).toBe("faltando");
});
