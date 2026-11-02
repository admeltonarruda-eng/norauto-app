import { describe, expect, test } from "bun:test";
import { totals, saldoContrato, concentracao, impactoReajuste, glosaPct } from "./measurement-finance";

const rows = [
  { status: "rascunho", bruto: 1000, glosa: 0, glosa_sla: 0, liquido: 1000 },
  { status: "em_validacao_fiscal", bruto: 500, glosa: 10, glosa_sla: 0, liquido: 490 },
  { status: "aprovado", bruto: 2000, glosa: 100, glosa_sla: 50, liquido: 1850 },
  { status: "rejeitado", bruto: 300, glosa: 0, glosa_sla: 0, liquido: 300 },
];

describe("regra financeira única", () => {
  test("rascunho é provisionado, não medido", () => {
    const t = totals(rows);
    expect(t.provisionado).toBe(1000);
    expect(t.medidoBruto).toBe(2500);
  });
  test("rejeitada não entra em nenhum total", () => {
    expect(totals(rows).medidoLiquido).toBe(2340);
  });
  test("aprovado soma glosa e SLA separadamente", () => {
    const t = totals(rows);
    expect(t.aprovadoGlosa).toBe(100);
    expect(t.aprovadoSla).toBe(50);
    expect(t.aprovadoLiquido).toBe(1850);
    expect(glosaPct(t)).toBe(0.075);
  });
  test("saldo = contratado − líquido aprovado, pode ficar negativo", () => {
    expect(saldoContrato(1000, 1850).saldo).toBe(-850);
  });
  test("concentração dos maiores clientes", () => {
    expect(concentracao([50, 30, 10, 10], 2)).toBe(0.8);
  });
  test("impacto do reajuste", () => {
    expect(impactoReajuste(10000, 4.5)).toBe(450);
  });
});
