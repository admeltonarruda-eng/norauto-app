import { describe, it, expect } from "vitest";
import { situacaoMandato, mesesSemReuniao, participacaoDds, cpfIgual } from "./sst-cipa-dds";
describe("CIPA", () => {
  const m = { inicio: "2026-01-15", fim: "2027-01-14" };
  it("situação do mandato com aviso de 60 dias", () => {
    expect(situacaoMandato(m, "2026-06-01")).toBe("vigente");
    expect(situacaoMandato(m, "2026-12-01")).toBe("a_vencer");
    expect(situacaoMandato(m, "2027-02-01")).toBe("encerrado");
  });
  it("reunião ordinária mensal: aponta meses sem reunião realizada, ignora o mês corrente", () => {
    const r = [{ data: "2026-01-20", tipo: "ordinaria", realizada: true }, { data: "2026-02-10", tipo: "extraordinaria", realizada: true }, { data: "2026-03-05", tipo: "ordinaria", realizada: false }];
    expect(mesesSemReuniao(m, r, "2026-04-10")).toEqual(["2026-02", "2026-03"]);
  });
});
describe("DDS", () => {
  it("participação pelo total de ativos da filial", () => { expect(participacaoDds(18, 24)).toBe(75); expect(participacaoDds(3, 0)).toBeNull(); });
  it("CPF confere só com 11 dígitos iguais", () => { expect(cpfIgual("123.456.789-01", "12345678901")).toBe(true); expect(cpfIgual("123", "123")).toBe(false); });
});
