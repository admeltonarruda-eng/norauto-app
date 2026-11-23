import { describe, it, expect } from "vitest";
import { vigenciaContrato } from "./contrato-vigencia";
const hoje = new Date(2026, 10, 23);
describe("vigenciaContrato", () => {
  it("término ontem = vencido", () => expect(vigenciaContrato({ data_vencimento: "2026-11-22" }, hoje)).toBe("vencido"));
  it("término em 60 dias = próximo", () => expect(vigenciaContrato({ data_vencimento: "2027-01-22" }, hoje)).toBe("proximo"));
  it("término em 61 dias = vigente", () => expect(vigenciaContrato({ data_vencimento: "2027-01-23" }, hoje)).toBe("vigente"));
  it("prazo indeterminado = vigente", () => expect(vigenciaContrato({ data_vencimento: "2020-01-01", prazo_indeterminado: true }, hoje)).toBe("vigente"));
});
