import { describe, it, expect } from "vitest";
import { fluxoFicticio } from "./fluxo-ficticio";

describe("Carteira independente do exercício Furacão", () => {
  it("calcula diagnóstico de 180 mil + 220 mil - 300 mil", () => {
    const etapas = fluxoFicticio();
    expect(etapas[0]?.resultado.saldoFinal).toBe(100000);
    expect(etapas[0]?.resultado.menorSaldo).toBe(0);
  });
  it("aplica queda de 30%, atraso de 21 dias e custos de 20%", () => {
    const crise = fluxoFicticio()[1]?.resultado;
    expect(crise?.saldoFinal).toBe(-26000);
    expect(crise?.menorSaldo).toBe(-180000);
    expect(crise?.ruptura).toBe("2026-11-29");
  });
  it("mitiga com economia de 20% e aporte de 200 mil sem dívida", () => {
    const resultado = fluxoFicticio()[2]?.resultado;
    expect(resultado?.saldoFinal).toBe(246000);
    expect(resultado?.menorSaldo).toBe(92000);
    expect(resultado?.ruptura).toBeNull();
  });
  it("encerra com o mesmo resultado e recria o exercício sem estado compartilhado", () => {
    const etapas = fluxoFicticio();
    expect(etapas[3]?.resultado).toEqual(etapas[2]?.resultado);
    if (etapas[0]) etapas[0].resultado.saldoFinal = 123;
    expect(fluxoFicticio()[0]?.resultado.saldoFinal).toBe(100000);
  });
});