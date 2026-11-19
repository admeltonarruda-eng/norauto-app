import { describe, it, expect } from "vitest";
import { linhasGestao, linhasRetroativo, gradeAbastecimento, manutControle } from "./monday";
import { lerBaseAbastecimento } from "./abastecimento-planilha";

const it_ = (id, name, cols) => ({ id, name, column_values: Object.entries(cols).map(([id, text]) => ({ id, text })) });

describe("monday → abastecimento", () => {
  it("separa diesel e Arla do mesmo abastecimento", () => {
    const l = linhasGestao(it_("1", "SZT-4H77 // 03/09/26 // Francisco // KM", { text_mktd2kc4: "SZT-4H77", date_mkryjt23: "2026-09-03", numeric_mkry98hb: "112.144", numeric_mktf87fn: "778.27", numeric_mm6vjd4j: "20", numeric_mm6vz58n: "99", numeric_mkrymwrr: "070984" }));
    const { grade } = gradeAbastecimento(l);
    const r = lerBaseAbastecimento(grade).linhas;
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ placa: "SZT4H77", litros: 112.14, valor_total: 778.27, km: 70984, motorista: "Francisco" });
    expect(r[1]).toMatchObject({ combustivel: "ARLA", litros: 20, valor_total: 99 });
  });
  it("ignora elemento sem litros", () => {
    expect(linhasGestao(it_("2", "TVS-4I80 // x", {}))).toHaveLength(0);
  });
  it("retroativo usa total da coluna", () => {
    const r = lerBaseAbastecimento(gradeAbastecimento(linhasRetroativo(it_("3", "100008", { date4: "2026-03-01", text_mm7mwd4v: "TVQ-1C05", numeric_mm7megbr: "16250", numeric_mm7mrzcw: "96.85", numeric_mm7mat52: "870.68", text_mm7mte9j: "DIESEL" }))).grade).linhas;
    expect(r[0]).toMatchObject({ placa: "TVQ1C05", valor_total: 870.68, km: 16250 });
  });
  it("controle de manutenção lê placa sem hífen", () => {
    expect(manutControle(it_("4", "TVQ-1C05", { numeric_mm14rx3b: "20000", numeric_mm6j4chx: "15000", date_mm14zbdj: "2026-03-31" }))).toMatchObject({ placa: "TVQ1C05", intervalo_km: 20000, km_ultima: 15000, data_ultima: "2026-03-31" });
  });
});
