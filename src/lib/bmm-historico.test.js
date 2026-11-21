import { describe, expect, test } from "bun:test";
import { ligarItensQqp, situacaoHistorico } from "./bmm-historico";

const q = (id, linha, descricao, preco, extra = {}) => ({ id, linha, descricao, preco_unitario: preco, preco_unitario_aditivo: null, vigencia_competencia: null, ...extra });
const it = (descricao, quantidade, valorUnitario) => ({ data: "", descricao, placa: null, aplicacao: "", quantidade, valorUnitario, total: quantidade * valorUnitario });
const base = { contractId: "c", competencia: "OUT/2026", periodoFim: "2026-10-15", hoje: "2026-11-21", criticas: 0, naoLigados: 0, totalBmm: 3300, medicaoMes: null, jaLancado: false, itens: [{ qqp_item_id: "q10", linha: "10", quantidade: 1, valor: 3300 }] };

describe("BMM histórico", () => {
  test("liga a linha do BMM ao QQP pelo preço unitário", () => {
    const r = ligarItensQqp([it("Locação Saveiro", 1, 3300)], [q("q10", "10", "Saveiro", 3300), q("q20", "20", "Km extra", 2.5)], "OUT/2026");
    expect(r.itens).toEqual([{ qqp_item_id: "q10", linha: "10", quantidade: 1, valor: 3300 }]);
  });
  test("preço repetido é desempatado pela descrição; sem desempate não liga", () => {
    const qqp = [q("a", "10", "Saveiro cabine", 3300), q("b", "30", "Strada cabine", 3300)];
    expect(ligarItensQqp([it("Locação Saveiro", 1, 3300)], qqp, null).itens[0]?.qqp_item_id).toBe("a");
    expect(ligarItensQqp([it("Veículo leve", 1, 3300)], qqp, null).naoLigados.length).toBe(1);
  });
  test("usa o preço do aditivo e ignora linha ainda não vigente", () => {
    const qqp = [q("a", "10", "Saveiro", 3000, { preco_unitario_aditivo: 3300 }), q("b", "11", "Saveiro novo", 3300, { vigencia_competencia: "DEZ/2026" })];
    expect(ligarItensQqp([it("Saveiro", 1, 3300)], qqp, "OUT/2026").itens[0]?.qqp_item_id).toBe("a");
  });
  test("nunca cria linha: preço que não existe no QQP fica sem ligação", () =>
    expect(ligarItensQqp([it("Outro", 1, 999)], [q("a", "10", "Saveiro", 3300)], null).naoLigados.length).toBe(1));
  test("histórico pronto só com mês encerrado", () => {
    expect(situacaoHistorico(base).pronto).toBe(true);
    expect(situacaoHistorico({ ...base, periodoFim: "2026-11-30" }).pronto).toBe(false);
  });
  test("não duplica: BMM já lançado ou medição do mês com valores", () => {
    expect(situacaoHistorico({ ...base, jaLancado: true }).pronto).toBe(false);
    expect(situacaoHistorico({ ...base, medicaoMes: { status: "aprovado", temItens: false } }).pronto).toBe(false);
    expect(situacaoHistorico({ ...base, medicaoMes: { status: "rascunho", temItens: true } }).pronto).toBe(false);
    expect(situacaoHistorico({ ...base, medicaoMes: { status: "rascunho", temItens: false } }).pronto).toBe(true);
  });
  test("linha sem QQP ou soma diferente do total bloqueia", () => {
    expect(situacaoHistorico({ ...base, naoLigados: 1 }).pronto).toBe(false);
    expect(situacaoHistorico({ ...base, totalBmm: 3500 }).pronto).toBe(false);
  });
});

test("situação do próximo BMM segue o fluxo até o envio", () => {
  const { situacaoProximoBmm } = require("./bmm-historico");
  expect(situacaoProximoBmm({ enviado: false, medicaoStatus: null, liberado: false })).toBe("a gerar");
  expect(situacaoProximoBmm({ enviado: false, medicaoStatus: "rascunho", liberado: false })).toBe("gerado");
  expect(situacaoProximoBmm({ enviado: false, medicaoStatus: "em_validacao_fiscal", liberado: false })).toBe("em aprovação");
  expect(situacaoProximoBmm({ enviado: false, medicaoStatus: "aprovado", liberado: false })).toBe("aguardando liberação");
  expect(situacaoProximoBmm({ enviado: false, medicaoStatus: "aprovado", liberado: true })).toBe("liberado");
  expect(situacaoProximoBmm({ enviado: true, medicaoStatus: "aprovado", liberado: true })).toBe("enviado");
});
