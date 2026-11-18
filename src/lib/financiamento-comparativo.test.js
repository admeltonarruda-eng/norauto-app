import { describe, expect, it } from "vitest";
import { bancoComparavel, comparativoPorEmpresa } from "./financiamento-comparativo";

describe("comparativo financiamento × fluxo de caixa", () => {
  it("o mesmo banco tem a mesma chave no contrato e na planilha", () => {
    expect(bancoComparavel("BANCO TOYOTA DO BRASIL S.A.")).toBe(bancoComparavel("PARC 05/48 TOYOTA HILUX"));
    expect(bancoComparavel("BANCO DA AMAZÔNIA S.A.")).toBe("BASA");
    expect(bancoComparavel("BANCO VOLKSWAGEN S.A.")).toBe(bancoComparavel("CARBANK SPIN 3/48"));
    expect(bancoComparavel("Banco CNH Industrial Capital (Iveco Capital)")).toBe("CNH");
    expect(bancoComparavel("Itaú Unibanco")).toBe("Itaú");
  });
  const contratos = [
    { empresa: "NRT", credor: "BANCO TOYOTA DO BRASIL S.A.", saldo: 900000, taxaAa: 0.18, cetAa: 0.2 },
    { empresa: "NRT", credor: "BANCO TOYOTA DO BRASIL S.A.", saldo: 100000, taxaAa: 0.1, cetAa: null },
    { empresa: "LOG", credor: "Itaú Unibanco", saldo: 500000, taxaAa: 0.1633, cetAa: 0.17 },
    { empresa: "NRT", credor: "Banco RCI", saldo: 0, taxaAa: 0.5, cetAa: 0.5 },
    { empresa: "NRT", credor: "BANCO CNH INDUSTRIAL CAPITAL S.A.", saldo: 300000, taxaAa: 0.16, cetAa: 0.18 },
  ];
  const fluxo = [
    { empresa: "NRT", credor: "Toyota", saldoInformado: null, saldoEstimado: 950000, programado: 0 },
    { empresa: "NRT", credor: "Santander", saldoInformado: 200000, saldoEstimado: 0, programado: 0 },
    { empresa: "LOG", credor: "Itaú", saldoInformado: 480000, saldoEstimado: 10, programado: 0 },
    { empresa: "NRT", credor: "CNH", saldoInformado: null, saldoEstimado: 0, programado: 50000 },
  ];
  it("saldo por empresa soma só os contratos dela; taxa é ponderada pelo saldo; quitados ficam fora", () => {
    const [nrt, log] = comparativoPorEmpresa(contratos, fluxo, ["NRT", "LOG"]);
    expect(nrt.saldo).toBe(1300000);
    expect(nrt.contratos).toBe(3);
    expect(nrt.taxaAa).toBeCloseTo((0.18 * 900000 + 0.1 * 100000 + 0.16 * 300000) / 1300000, 6);
    expect(log.saldo).toBe(500000);
    expect(log.taxaAa).toBeCloseTo(0.1633, 6);
  });
  it("compara com o fluxo: informado tem prioridade sobre o estimado e banco só da planilha entra com saldo zero", () => {
    const [nrt, log] = comparativoPorEmpresa(contratos, fluxo, ["NRT", "LOG"]);
    const toyota = nrt.bancos.find((b) => b.banco === "Toyota");
    expect(toyota).toMatchObject({ saldo: 1000000, fluxo: 950000, fluxoFonte: "estimado", diferenca: 50000 });
    expect(nrt.bancos.find((b) => b.banco === "Santander")).toMatchObject({ saldo: 0, contratos: 0, fluxo: 200000, fluxoFonte: "informado", diferenca: -200000 });
    expect(nrt.fluxo).toBe(1150000);
    expect(nrt.diferenca).toBe(-150000); // só Toyota (+50 mil) e Santander (−200 mil); CNH não tem saldo na planilha
    expect(nrt.bancos.find((b) => b.banco === "CNH")).toMatchObject({ saldo: 300000, fluxo: null, fluxoFonte: "nao_informado", diferenca: null });
    expect(nrt.semSaldoNoFluxo).toEqual(["CNH"]);
    expect(log.bancos[0]).toMatchObject({ banco: "Itaú", fluxo: 480000, fluxoFonte: "informado", diferenca: 20000 });
  });
  it("sem acesso ao fluxo de caixa a comparação fica vazia, não zero", () => {
    const [nrt] = comparativoPorEmpresa(contratos, null, ["NRT"]);
    expect(nrt.fluxo).toBeNull();
    expect(nrt.diferenca).toBeNull();
  });
});
