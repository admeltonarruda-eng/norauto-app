import { describe, it, expect } from "vitest";
import { previsaoDeAgendamento } from "./manutencao";
const a = (proximoKm: number | null, proximaData: string | null) => ({ codigo: "M1", nome: "", proximoKm, proximaData });
describe("situação da agenda vista pelo cliente", () => {
  it("vencida por km", () => expect(previsaoDeAgendamento(a(50000, null), 50100, "2026-11-21").situacao).toBe("vencido"));
  it("próxima por km (até 2.000 km)", () => expect(previsaoDeAgendamento(a(50000, null), 48500, "2026-11-21").situacao).toBe("proximo"));
  it("vencida por tempo mesmo com km em dia", () => expect(previsaoDeAgendamento(a(90000, "2026-11-20"), 48000, "2026-11-21").situacao).toBe("vencido"));
  it("dentro do prazo", () => expect(previsaoDeAgendamento(a(90000, "2027-06-01"), 48000, "2026-11-21").situacao).toBe("em_dia"));
});
