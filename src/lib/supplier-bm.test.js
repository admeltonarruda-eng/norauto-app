import { describe, expect, test } from "bun:test";
import { parseSupplierSheet, supplierDifference, supplierSignedDifference, findSupplierHeader, parseSupplierClosing } from "./supplier-bm";

describe("supplier BM", () => {
  test("merged titles never outrank actual supplier columns", () => {
    expect(findSupplierHeader([Array(31).fill("MINERAÇÃO PARAGOMINAS S/A"), [], ["LINHA QQP", "QTD VALIDADA FISCAL", "VLR UNT", "TOTAL DO VEÍCULO"]])).toBe(2);
  });
  test("official monthly fraction is not divided again, exact daily glosa is preserved and supplier SLA is ignored", () => {
    const parsed = parseSupplierClosing([
      ["LINHA QQP", "QTD VALIDADA FISCAL", "VLR UNT", "TOTAL DO VEÍCULO"],
      ["50.60", 26 / 30, 9570, 8294],
      ["GLOSA VEIC. S/ RESERVA", null, null, -1276],
      ["DESCONTO SLA", null, null, 14049.5092],
    ], [
      ["QUAL O TIPO DE COBRANÇA", "VALOR AUTORIZADO FISCAL", "STATUS DE APROVAÇÃO", "CENTRO DE CUSTO"],
      ["50.150 - Avarias", 581.96, "AUTORIZADO", "P3162006"],
      ["50.150 - Avarias", 200, "NÃO AUTORIZADO", "P3162006"],
    ]);
    expect(parsed.services[0]).toEqual({ linha: "50.60", quantidade: 0.867, valor: 9570, valor_glosa: 1276 });
    expect(parsed.glosa).toBe(1276);
    expect(parsed.expenses).toHaveLength(1);
    expect(parsed.expenses[0].valor).toBe(581.96);
  });
  test("uses monthly quantity, not daily quantity in the real supplier format", () => {
    const rows = parseSupplierSheet([
      ["LINHA QQP", "DIARIAS", "QTD VALIDADA FISCAL", "VLR UNT", "TOTAL DO VEÍCULO"],
      ["40.20", 30, 1, 8784.78, 8784.78],
    ]);
    expect(rows).toEqual([{ linha: "40.20", qtd: 1, preco: 8784.78, subtotal: 8784.78 }]);
  });
  test("rounds each subtotal before summing", () => {
    const rows = parseSupplierSheet([["Linha QQP", "Subtotal"], ["50.80", 1.2344], ["50.80", 1.2344]]);
    expect(rows.reduce((sum, row) => sum + row.subtotal, 0)).toBe(2.468);
  });
  test("preserves distinct line codes and ignores summary prose", () => {
    const rows = parseSupplierSheet([["Linha QQP", "Subtotal"], ["50.100", 9440], ["50.10", 100], ["TOTAL", 9540]]);
    expect(rows.map((row) => row.linha)).toEqual(["50.100", "50.10"]);
  });
  test("reads expense source values, not the already authorized amounts", () => {
    const rows = parseSupplierSheet([["QUAL O TIPO DE COBRANÇA", "VALOR", "VALOR AUTORIZADO FISCAL"], ["50.150 - 3º TAC Avarias", 36, 21]], true);
    expect(rows[0]).toEqual({ linha: "50.150", qtd: 36, preco: 1, subtotal: 36 });
  });
  test("calculates excess only, without deducting it again from validated value", () => {
    expect(supplierDifference(8784.78, 8609.08)).toBe(175.7);
    expect(supplierDifference(100, 120)).toBe(0);
  });
  test("ignores expenses not authorized by the fiscal", () => {
    const rows = parseSupplierSheet([["QUAL O TIPO DE COBRANÇA", "VALOR", "STATUS DE APROVAÇÃO"], ["50.150 - Avarias", 36, "AUTORIZADO"], ["50.150 - Avarias", 50, "REPROVADO"]], true);
    expect(rows.map((r) => r.subtotal)).toEqual([36]);
  });
  test("signed difference shows supplier below Hydro", () => {
    expect(supplierSignedDifference(100, 120)).toBe(-20);
  });
});
