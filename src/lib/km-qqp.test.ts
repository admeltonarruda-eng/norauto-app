import { describe, it, expect } from "vitest";
import { kmPorPlaca, apurarKm, mesesEntre } from "./km-qqp";
const L = (placa: string, data: string, km: number, fonte = "abastecimento") => ({ placa, data, km, fonte });
describe("cobrança de km do QQP", () => {
  it("km do mês usa a maior leitura de qualquer fonte menos a maior anterior", () => {
    const r = kmPorPlaca(["A"], [L("A", "2026-10-30", 10000), L("A", "2026-11-10", 11000), L("A", "2026-11-28", 13500, "O.S.")], "2026-11-01", "2026-11-30");
    expect(r[0]).toMatchObject({ km: 3500, fonte: "O.S.", porFonte: { abastecimento: 11000, "O.S.": 13500 } });
  });
  it("placa sem leitura fica para conferência, sem inventar", () => {
    const r = kmPorPlaca(["A"], [], "2026-11-01", "2026-11-30");
    expect(r[0]!.km).toBeNull();
    expect(apurarKm({ modo: "mensal", franquiaVeiculo: 3000, placas: r, meses: 1, jaCobrado: 0 }).semLeitura).toEqual(["A"]);
  });
  it("mensal: franquia da frota somada, sobra de um compensa outro", () => {
    const placas = [{ placa: "A", km: 4000, de: 0, ate: 0, fonte: "x" }, { placa: "B", km: 1000, de: 0, ate: 0, fonte: "x" }];
    expect(apurarKm({ modo: "mensal", franquiaVeiculo: 3000, placas, meses: 1, jaCobrado: 0 }).quantidade).toBe(0);
    placas[1]!.km = 2500;
    expect(apurarKm({ modo: "mensal", franquiaVeiculo: 3000, placas, meses: 1, jaCobrado: 0 }).quantidade).toBe(500);
  });
  it("global: acumulado × franquia acumulada, cobra só o novo excedente", () => {
    const placas = [{ placa: "A", km: 10000, de: 0, ate: 0, fonte: "x" }];
    expect(apurarKm({ modo: "global", franquiaVeiculo: 3000, placas, meses: 3, jaCobrado: 400 }).quantidade).toBe(600);
    expect(apurarKm({ modo: "global", franquiaVeiculo: 3000, placas, meses: 3, jaCobrado: 1000 }).quantidade).toBe(0);
  });
  it("meses do contrato", () => expect(mesesEntre("2026-08-01", "2026-11-30")).toBe(4));
});
