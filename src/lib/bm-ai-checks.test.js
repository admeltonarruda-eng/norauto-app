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

describe("conferência de BM — funções novas", () => {
  const ctx = (over = {}) => ({ ...contrato, qqp: [{ linha: "10", descricao: "Van", preco_unitario: 100, preco_unitario_aditivo: 120, vigencia_competencia: "NOV/2026", quantidade_contratada: 10, qtd_medida_anterior: 9 }], ...over });
  const b = (over = {}) => bm({ competencia: "OUT/2026", valor_total: 100, bms_anteriores_informado: null, linhas: [{ descricao: "Van", linha_qqp: "10", quantidade: 1, unidade: "un", valor_unitario: 100, valor_total: 100 }], ...over });
  test("antes da vigência do aditivo, só o preço original vale", () => {
    expect(conferirBm(b(), ctx(), medicoes).issues.some((i) => i.categoria === "preco")).toBe(false);
    expect(conferirBm(b({ linhas: [{ descricao: "Van", linha_qqp: "10", quantidade: 1, unidade: "un", valor_unitario: 120, valor_total: 120 }], valor_total: 120 }), ctx(), medicoes).issues.some((i) => i.categoria === "preco")).toBe(true);
  });
  test("quantidade acima do contratado é crítica", () => {
    const r = conferirBm(b({ linhas: [{ descricao: "Van", linha_qqp: "10", quantidade: 2, unidade: "un", valor_unitario: 100, valor_total: 200 }], valor_total: 200 }), ctx(), medicoes);
    expect(r.issues.some((i) => i.categoria === "quantidade" && i.severidade === "critica")).toBe(true);
  });
  test("saldo do contrato ultrapassado", () => {
    expect(conferirBm(b(), ctx({ valor_contratado: 1000, valor_medido_anterior: 950 }), medicoes).issues.some((i) => i.titulo.includes("saldo do contrato"))).toBe(true);
  });
  test("CNPJ da Norauto é aceito; outro gera alerta", () => {
    const v = { cnpjs_validos: ["83.368.837/0001-15", "54.474.245/0001-80"] };
    expect(conferirBm(b(), ctx({ ...v, cnpjs_documento: ["83368837000115"] }), medicoes).issues.some((i) => i.titulo.includes("CNPJ"))).toBe(false);
    expect(conferirBm(b(), ctx({ ...v, cnpjs_documento: ["11.111.111/0001-11"] }), medicoes).issues.some((i) => i.titulo.includes("CNPJ"))).toBe(true);
  });
  test("BM com número já lançado em outra competência", () => {
    expect(conferirBm(b(), ctx({ bms_lancados: [{ bm: "11/2026", competencia: "SET/2026" }] }), medicoes).issues.some((i) => i.categoria === "duplicidade" && i.titulo.includes("já lançado"))).toBe(true);
  });
});

import { alertasConferencia } from "./bm-ai-checks";
describe("avisos da conferência", () => {
  const i = (categoria, titulo, resolvido = false) => ({ id: "x", origem: "regra", severidade: "critica", categoria, titulo, detalhe: "", esperado: null, encontrado: null, acao: "", responsavel: "fiscal", resolvido });
  test("preço, saldo e duplicado avisam; resolvidos não", () => {
    expect(alertasConferencia([i("preco", "Preço unitário fora do contrato"), i("quantidade", "Quantidade acima do contratado (linha 10)"), i("duplicidade", "BM nº 4 já lançado")]).sort()).toEqual(["duplicado", "preco", "saldo"]);
    expect(alertasConferencia([i("preco", "Preço", true), i("duplicidade", "Período sobrepõe a medição")])).toEqual([]);
  });
});
