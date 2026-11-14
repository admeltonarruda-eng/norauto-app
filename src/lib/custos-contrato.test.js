import { describe, expect, it } from "vitest";
import { linhasCustoOs, mesesDoPeriodo, resumoCustos } from "./custos-contrato";

const OS = (o) => ({ id: "o1", numero: 1, veiculo_id: "v1", contract_id: "c1", status: "em_execucao", tipo: "preventiva", oc_emitida_em: "2026-10-10T12:00:00Z", oc_desconto: 0, oc_frete: 0, fornecedor: "Oficina A", ...o });
const IT = (o) => ({ os_id: "o1", orcamento_id: null, tipo: "peca", quantidade: 1, valor_unitario: 100, ...o });
const C = [{ id: "c1", contratada: "ALCOA", numero_contrato: "CTR1", cnpj: null }, { id: "c2", contratada: "DOW", numero_contrato: "CTR2", cnpj: null }];

describe("custos de manutenção por contrato", () => {
  it("separa peças e mão de obra; total = peças + mão de obra − desconto + frete", () => {
    const [l] = linhasCustoOs([OS({ oc_desconto: 20, oc_frete: 35 })], [IT({ quantidade: 2, valor_unitario: 150 }), IT({ tipo: "servico", valor_unitario: 200 })], []);
    expect(l).toMatchObject({ pecas: 300, maoObra: 200, desconto: 20, frete: 35, total: 515, data: "2026-10-10" });
  });
  it("cada fornecedor aprovado é uma linha com seu desconto e frete; itens sem fornecedor ficam à parte", () => {
    const ls = linhasCustoOs([OS({})],
      [IT({ orcamento_id: "a" }), IT({ orcamento_id: "b", tipo: "servico", valor_unitario: 80 }), IT({ valor_unitario: 10 })],
      [{ id: "a", os_id: "o1", fornecedor: "Peças X", oc_desconto: 5, oc_frete: 0 }, { id: "b", os_id: "o1", fornecedor: "Oficina Y", oc_desconto: 0, oc_frete: 12 }]);
    expect(ls.map((l) => [l.fornecedor, l.pecas, l.maoObra, l.total])).toEqual([["Peças X", 100, 0, 95], ["Oficina Y", 0, 80, 92], [null, 10, 0, 10]]);
  });
  it("O.S. cancelada ou sem ordem de compra emitida não entra no custo", () => {
    expect(linhasCustoOs([OS({ status: "cancelada" }), OS({ id: "o2", oc_emitida_em: null })], [IT({}), IT({ os_id: "o2" })], [])).toEqual([]);
  });
  it("o período usa a data da ordem de compra e a soma dos contratos é o total geral", () => {
    const ls = linhasCustoOs(
      [OS({}), OS({ id: "o2", numero: 2, contract_id: "c2", oc_emitida_em: "2026-11-03T00:00:00Z", oc_frete: 50 }), OS({ id: "o3", numero: 3, contract_id: null }), OS({ id: "o4", numero: 4, oc_emitida_em: "2026-12-01T15:00:00Z" })],
      [IT({}), IT({ os_id: "o2", tipo: "servico", valor_unitario: 400 }), IT({ os_id: "o3", valor_unitario: 30 }), IT({ os_id: "o4" })], []);
    const r = resumoCustos(ls, "2026-10-01", "2026-11-30", C);
    expect(r.totais).toMatchObject({ os: 3, pecas: 130, maoObra: 400, frete: 50, total: 580 });
    expect(r.porContrato.map((g) => [g.nome, g.total])).toEqual([["DOW", 450], ["ALCOA", 100], ["Sem contrato", 30]]);
    expect(r.porContrato.reduce((s, g) => s + g.total, 0)).toBe(r.totais.total);
    expect(r.porMes.map((m) => [m.mes, m.total])).toEqual([["2026-10", 130], ["2026-11", 450]]);
  });
  it("OC emitida à noite no último dia do mês (horário de Brasília) conta no próprio mês", () => {
    const [l] = linhasCustoOs([OS({ oc_emitida_em: "2026-11-01T01:30:00Z" })], [IT({})], []);
    expect(l.data).toBe("2026-10-31");
  });
  it("lista os meses do período, virando o ano", () => {
    expect(mesesDoPeriodo("2025-12-15", "2026-02-03")).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
});
