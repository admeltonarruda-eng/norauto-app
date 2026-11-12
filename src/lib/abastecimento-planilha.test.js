import { describe, expect, it } from "vitest";
import { chaveUnica, dataISO, lerBaseAbastecimento, mesmoConteudo } from "./abastecimento-planilha";

const CAB = ["Data", "Mês", "Contrato", "Placa", "Motorista", "KM Atual", "Litros Abastecidos", "Valor Litro", "Valor Total", "Tipo Combustivel", "KM/L", "NOTA", "POSTO"];
const linha = (o = {}) => { const b = { d: 46082, c: "AGROPALMA S/A", p: "TWE-3I09", m: "Cleidson", km: 15242, l: 53.18, vl: 5.89, vt: 313.23, comb: "diesel", nota: "", posto: "" , ...o };
  return [b.d, "2026-03", b.c, b.p, b.m, b.km, b.l, b.vl, b.vt, b.comb, 7.97, b.nota, b.posto]; };

describe("planilha BASE_ABASTECIMENTO", () => {
  it("data em número de série do Excel 46082 vira 2026-03-01; dd/mm/aaaa também é aceita", () => {
    expect(dataISO(46082)).toBe("2026-03-01");
    expect(dataISO("05/11/2026")).toBe("2026-11-05");
  });
  it("lê placa, km, litros, valor, combustível e contrato da linha", () => {
    const { linhas } = lerBaseAbastecimento([CAB, linha()]);
    expect(linhas[0]).toMatchObject({ data: "2026-03-01", placa: "TWE3I09", km: 15242, litros: 53.18, valor_total: 313.23, combustivel: "DIESEL", contrato_ref: "AGROPALMA S/A", linha: 2 });
  });
  it("valor total vazio = litros × valor do litro", () => {
    expect(lerBaseAbastecimento([CAB, linha({ vt: "", l: 100, vl: 6.2 })]).linhas[0].valor_total).toBe(620);
  });
  it("linha sem data, sem placa ou com litros zerados é ignorada com o motivo", () => {
    const r = lerBaseAbastecimento([CAB, linha({ d: "" }), linha({ p: "" }), linha({ l: 0 })]);
    expect(r.linhas).toHaveLength(0);
    expect(r.ignoradas.map((x) => x.motivo)).toEqual(["data ausente ou inválida", "placa ausente", "litros ausentes ou zerados"]);
  });
  it("linha repetida (mesma placa, dia, km, litros e valor) entra uma vez só; a repetida é ignorada com o motivo", () => {
    const { linhas, ignoradas } = lerBaseAbastecimento([CAB, linha(), linha({ p: "TWE3I09" })]);
    expect(linhas.map((l) => l.chave)).toEqual(["TWE3I09|2026-03-01|15242|1"]);
    expect(ignoradas).toEqual([{ linha: 3, motivo: "lançamento repetido (igual à linha 2) — só um é aceito" }]);
  });
  it("mesma placa, dia e km com litros diferentes (ex.: diesel + arla) são dois lançamentos", () => {
    const { linhas } = lerBaseAbastecimento([CAB, linha(), linha({ l: 1, vt: 125, comb: "arla" })]);
    expect(linhas.map((l) => l.chave)).toEqual(["TWE3I09|2026-03-01|15242|1", "TWE3I09|2026-03-01|15242|2"]);
  });
  it("a repetida não muda a chave das linhas seguintes", () => {
    const { linhas } = lerBaseAbastecimento([CAB, linha(), linha(), linha({ l: 1, vt: 125 })]);
    expect(linhas.map((l) => l.chave)).toEqual(["TWE3I09|2026-03-01|15242|1", "TWE3I09|2026-03-01|15242|3"]);
  });
  it("identidade única: 'TWE-3I09' e 'TWE3I09' com mesmos dia, km, litros e valor são o mesmo abastecimento", () => {
    expect(chaveUnica("TWE-3I09", "2026-03-01", 15242, 53.18, 313.23)).toBe(chaveUnica("TWE3I09", "2026-03-01", 15242, 53.180, 313.230));
    expect(chaveUnica("TWE3I09", "2026-03-01", null, 53.18, 313.23)).not.toBe(chaveUnica("TWE3I09", "2026-03-01", 15242, 53.18, 313.23));
  });
  it("corrigir os litros na planilha mantém a mesma chave (atualiza o lançamento, não duplica)", () => {
    const a = lerBaseAbastecimento([CAB, linha()]).linhas[0];
    const b = lerBaseAbastecimento([CAB, linha({ l: 60 })]).linhas[0];
    expect(b.chave).toBe(a.chave);
    expect(mesmoConteudo(b, a)).toBe(false);
    expect(mesmoConteudo(a, { ...a })).toBe(true);
  });
  it("sem a coluna Placa a importação para e avisa", () => {
    expect(lerBaseAbastecimento([["Data", "Litros"], [46082, 10]]).faltando).toEqual(["PLACA"]);
  });
});
