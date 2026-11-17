import { describe, expect, it } from "vitest";
import { corrigirData, lerFluxoCaixa, mesDoCabecalho, normTexto } from "./fluxo-caixa-planilha";

// Datas como número de série do Excel (2026-01-02 = 46024).
const serie = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 864e5);
const planilha = [
  ["DESPESA X RECEITA NORAUTO  01/2026"],
  ["DATA", "BANCOS", "", "", "SALDOS"],
  [serie("2025-12-31"), "ITAÚ", "", "", -1000],
  [serie("2025-12-31"), "SANTANDER", "", "", 500],
  ["SALDO INICIAL 01-2026", "", "", "", -500],
  ["DATA", "CLIENTE / FORNECEDOR", "FINALIDADE", "A RECEBER", "A PAGAR", "SALDO"],
  [serie("2025-01-02"), "TECH-MEDIÇÃO 11/2025-NF 3520-ITAÚ", "LOCAÇÃO VEÍCULO", 2000, "", 1500],
  [serie("2026-01-02"), "TARIFAS", "TARIFA BANCÁRIA", "", 50, 1450],
  [serie("2026-01-02"), "", "-", "", "", 1450],
  ["TOTAL", "", "", 2000, 50],
  [31, "CARLOS - DEPOSITO INDEVIDO", "DEPÓSITO INDEVIDO", 100, "", 1550],
  ["", "TOTAL GERAL - 01-2026", "", 2100, 60],
  ["NORAUTO - FLUXO FEVEREIRO/2026"],
  [serie("2026-02-03"), "TARIFAS", "TARIFA BANCÁRIA", "", 50, 1500],
  [serie("2026-02-03"), "TARIFAS", "TARIFA BANCÁRIA", "", 50, 1440],
];

describe("leitura da aba FC DIÁRIO", () => {
  const r = lerFluxoCaixa(planilha);
  it("saldo inicial e bancos vêm do bloco antes do SALDO INICIAL", () => {
    expect(r.saldoInicial).toBe(-500);
    expect(r.bancos.map((b) => b.banco)).toEqual(["ITAÚ", "SANTANDER"]);
  });
  it("só linhas com data e valor viram lançamentos; linhas vazias são contadas", () => {
    expect(r.lancamentos).toHaveLength(5);
    expect(r.semValor).toBe(1);
  });
  it("ano digitado errado vale o ano do bloco", () => {
    expect(r.lancamentos[0].data).toBe("2026-01-02");
    expect(r.lancamentos[0].data_lida).toBe("2025-01-02");
    expect(r.lancamentos[0].data_corrigida).toBe(true);
  });
  it("data com só o dia (31) vira o dia 31 do mês do bloco", () => {
    expect(r.lancamentos[2].data).toBe("2026-01-31");
  });
  it("cada bloco define a competência", () => {
    expect(r.lancamentos.map((l) => l.competencia)).toEqual(["2026-01-01", "2026-01-01", "2026-01-01", "2026-02-01", "2026-02-01"]);
  });
  it("mesma linha repetida no mesmo dia recebe chave própria", () => {
    expect(r.lancamentos[3].chave).not.toBe(r.lancamentos[4].chave);
    expect(r.lancamentos[4].chave.endsWith("#2")).toBe(true);
  });
  it("TOTAL GERAL do mês é guardado para conferência", () => {
    expect(r.meses).toEqual([{ competencia: "2026-01-01", receber: 2100, pagar: 60 }]);
  });
  it("aponta a linha onde a coluna SALDO da planilha deixa de bater (1500 esperado 1450)", () => {
    expect(r.quebraSaldo).toEqual({ linha: 15, planilha: 1440, calculado: 1450 });
  });
});

describe("datas e cabeçalhos", () => {
  it("mês do cabeçalho por nome ou por mm/aaaa", () => {
    expect(mesDoCabecalho("NORAUTO - FLUXO NOVEMBRO/2026")).toEqual({ ano: 2026, mes: 11 });
    expect(mesDoCabecalho("DESPESA X RECEITA LOGÍSTICA  01/2026")).toEqual({ ano: 2026, mes: 1 });
    expect(mesDoCabecalho("TECH TECNOLOGIA")).toBeNull();
  });
  it("lançamento de novembro dentro do bloco de dezembro mantém novembro", () => {
    expect(corrigirData("2025-11-28", { ano: 2026, mes: 12 })).toBe("2026-11-28");
  });
  it("mês muito diferente do bloco usa o mês do bloco", () => {
    expect(corrigirData("2026-06-10", { ano: 2026, mes: 9 })).toBe("2026-09-10");
  });
  it("finalidade normalizada", () => {
    expect(normTexto(" Cartório. ")).toBe("CARTORIO");
    expect(normTexto("-")).toBe("");
  });
});
