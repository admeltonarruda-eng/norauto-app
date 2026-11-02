import { describe, expect, test } from "bun:test";
import { conferirBm, normalizarCompetencia } from "./bm-ai-checks";

const contrato = {
  numero_contrato: "306.2025",
  data_inicio: "2025-12-01",
  data_vencimento: "2028-12-01",
  qqp: [
    { linha: "1", descricao: "Van", preco_unitario: 32350, preco_unitario_aditivo: null },
    { linha: "1R", descricao: "Van reajuste", preco_unitario: 34614.5, preco_unitario_aditivo: null },
  ],
};
const med = (competencia, ini, fim, valor, corridas = 0) => ({ id: competencia, competencia, periodo_inicio: ini, periodo_fim: fim, valor_bruto: valor, status: "em_validacao_fiscal", corridas });
const medicoes = [
  med("JUL/2026", "2026-07-01", "2026-07-31", 138458),
  med("AGO/2026", "2026-08-01", "2026-08-31", 138458),
  med("SET/2026", "2026-09-01", "2026-09-30", 138458),
  med("OUT/2026", "2026-10-01", "2026-10-31", 138458),
];
const bm = (over = {}) => ({
  bm_numero: "11/2026", contrato_numero: "306.2025", fornecedor: "Norauto", competencia: "OUTUBRO/2026",
  periodo_inicio: "2026-10-01", periodo_fim: "2026-10-31", valor_total: 138458,
  bms_anteriores_informado: 415374, total_realizado_informado: null, saldo_informado: null,
  linhas: [{ descricao: "4 vans", linha_qqp: null, quantidade: 4, unidade: "van", valor_unitario: 34614.5, valor_total: 138458 }],
  corridas_quantidade: null, corridas_km_total: null, observacoes: [], ...over,
});

describe("conferência de BM", () => {
  test("BM correto não gera divergência e acha a medição pela competência", () => {
    const { issues, medicao } = conferirBm(bm(), contrato, medicoes);
    expect(medicao?.competencia).toBe("OUT/2026");
    expect(issues).toEqual([]);
  });
  test("preço unitário fora da QQP é crítico", () => {
    const { issues } = conferirBm(bm({ valor_total: 140000, linhas: [{ descricao: "4 vans", linha_qqp: null, quantidade: 4, unidade: null, valor_unitario: 35000, valor_total: 140000 }] }), contrato, medicoes);
    expect(issues.some((i) => i.categoria === "preco" && i.severidade === "critica")).toBe(true);
  });
  test("quantidade × unitário diferente do total da linha é crítico", () => {
    const { issues } = conferirBm(bm({ linhas: [{ descricao: "4 vans", linha_qqp: null, quantidade: 3, unidade: null, valor_unitario: 34614.5, valor_total: 138458 }] }), contrato, medicoes);
    expect(issues.some((i) => i.categoria === "valor" && i.titulo.startsWith("Conta não fecha"))).toBe(true);
  });
  test("período fora da vigência do contrato é crítico", () => {
    const { issues } = conferirBm(bm({ competencia: "DEZ/2028", periodo_inicio: "2028-12-01", periodo_fim: "2028-12-31" }), contrato, medicoes);
    expect(issues.some((i) => i.titulo === "Período fora da vigência do contrato")).toBe(true);
  });
  test("período que invade medição anterior com valor é duplicidade crítica", () => {
    const { issues } = conferirBm(bm({ periodo_inicio: "2026-09-20" }), contrato, medicoes);
    const dup = issues.find((i) => i.categoria === "duplicidade");
    expect(dup?.severidade).toBe("critica");
    expect(dup?.titulo).toContain("SET/2026");
  });
  test("acumulado de BMs anteriores diferente da soma do sistema é alerta", () => {
    const { issues } = conferirBm(bm({ bms_anteriores_informado: 1348348 }), contrato, medicoes);
    expect(issues.some((i) => i.titulo === "Acumulado de BMs anteriores diverge do sistema" && i.esperado === (415374).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))).toBe(true);
  });
  test("variação de valor acima de 20% da média recente é alerta", () => {
    const { issues } = conferirBm(bm({ valor_total: 170000, linhas: [] }), contrato, medicoes);
    expect(issues.some((i) => i.categoria === "valor" && i.titulo.startsWith("Valor acima da média recente"))).toBe(true);
  });
  test("variação de 30% ou menos nas corridas não alerta; acima disso alerta", () => {
    const comCorridas = medicoes.map((m) => ({ ...m, corridas: 100 }));
    const ok = conferirBm(bm({ competencia: "NOV/2026", periodo_inicio: "2026-11-01", periodo_fim: "2026-11-30", corridas_quantidade: 130 }), contrato, comCorridas);
    expect(ok.issues.some((i) => i.categoria === "corrida")).toBe(false);
    const alto = conferirBm(bm({ competencia: "NOV/2026", periodo_inicio: "2026-11-01", periodo_fim: "2026-11-30", corridas_quantidade: 131 }), contrato, comCorridas);
    expect(alto.issues.some((i) => i.categoria === "corrida")).toBe(true);
  });
  test("normaliza competência por extenso e numérica", () => {
    expect(normalizarCompetencia("Outubro 2026")).toBe("OUT/2026");
    expect(normalizarCompetencia("10/2026")).toBe("OUT/2026");
  });
});
