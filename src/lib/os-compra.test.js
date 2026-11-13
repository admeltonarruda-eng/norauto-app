import { describe, expect, it } from "vitest";
import { MIN_ORCAMENTOS, acimaDoMenor, ajustesLidos, indicadoresDescontoFrete, normalizarItens, pecasSemFoto, sugestaoAjuste, totaisCompra, totaisOrdemCompra, validarAjustes, validarEscolha, valoresOrcamento } from "./os-compra";

const O = (id, valor_total) => ({ id, fornecedor: id, valor_total, valor_pecas: 0, valor_servicos: 0, escolhido: false, itens: [] });

describe("cotação da O.S.", () => {
  it("exige pelo menos 3 orçamentos para escolher o fornecedor", () => {
    expect(MIN_ORCAMENTOS).toBe(3);
    expect(validarEscolha([O("a", 100), O("b", 120)], "a", "")).toMatch(/pelo menos 3/);
    expect(validarEscolha([O("a", 100), O("b", 120), O("c", 130)], "a", "")).toBeNull();
  });
  it("aceita 4 ou mais orçamentos", () => {
    expect(validarEscolha([O("a", 100), O("b", 120), O("c", 130), O("d", 90)], "d", null)).toBeNull();
  });
  it("orçamento que não é o menor exige justificativa", () => {
    const orcs = [O("a", 100), O("b", 120), O("c", 130)];
    expect(validarEscolha(orcs, "b", "  ")).toMatch(/justificativa/);
    expect(validarEscolha(orcs, "b", "Prazo de entrega menor")).toBeNull();
    expect(acimaDoMenor(orcs, "b")).toEqual({ valor: 20, pct: 0.2 });
    expect(acimaDoMenor(orcs, "a")).toBeNull();
  });
});

describe("ordem de compra", () => {
  it("soma peças e serviços separadamente", () => {
    const t = totaisCompra([
      { tipo: "peca", quantidade: 2, valor_unitario: 45.5 },
      { tipo: "peca", quantidade: 1, valor_unitario: 310 },
      { tipo: "servico", quantidade: 1.5, valor_unitario: 120 },
    ]);
    expect(t).toEqual({ pecas: 401, servicos: 180, total: 581 });
  });
  it("itens lidos: descarta linha sem descrição, quantidade mínima 1 e valor em formato brasileiro", () => {
    const i = normalizarItens([{ tipo: "servico", descricao: "Mão de obra", quantidade: 0, valor_unitario: "1.250,40" }, { descricao: "" }]);
    expect(i).toEqual([{ tipo: "servico", codigo: null, descricao: "Mão de obra", quantidade: 1, unidade: "UN", valor_unitario: 1250.4 }]);
  });
  it("total do orçamento vem dos itens e mostra a diferença para o total impresso", () => {
    const v = valoresOrcamento([{ tipo: "peca", codigo: null, descricao: "Filtro", quantidade: 2, unidade: "UN", valor_unitario: 50 }], { total: 110 });
    expect(v).toEqual({ pecas: 100, servicos: 0, bruto: 100, desconto: 0, frete: 0, total: 100, diferenca: 10 });
    expect(valoresOrcamento([], { pecas: 300, servicos: 200 })).toMatchObject({ pecas: 300, servicos: 200, total: 500, diferenca: 0 });
  });
  it("aponta peça trocada sem foto de antes ou de depois", () => {
    const itens = [{ id: "p1", tipo: "peca", descricao: "Pastilha" }, { id: "p2", tipo: "peca", descricao: "Disco" }, { id: "s1", tipo: "servico", descricao: "MO" }];
    const fotos = [{ id: "f1", momento: "antes", compra_item_id: "p1" }, { id: "f2", momento: "depois", compra_item_id: "p1" }, { id: "f3", momento: "antes", compra_item_id: "p2" }];
    expect(pecasSemFoto(itens, fotos)).toEqual([{ id: "p2", descricao: "Disco", antes: true, depois: false }]);
  });
});

const IT = (tipo, quantidade, valor_unitario) => ({ tipo, codigo: null, descricao: "x", quantidade, unidade: "UN", valor_unitario });
// Orçamento Automecânica Costa nº 321: itens somam R$ 893,99 e o total impresso é R$ 844,00.
const COSTA = [IT("peca", 1, 81), IT("peca", 1, 26), IT("peca", 1, 115), IT("peca", 1, 32), IT("peca", 8, 55), IT("servico", 1, 199.99)];

describe("desconto e frete do orçamento", () => {
  it("total impresso menor que a soma dos itens vira desconto (R$ 49,99 no orçamento 321)", () => {
    const a = ajustesLidos(COSTA, { valor_total: 844, valor_desconto: null, valor_frete: null });
    expect(a).toEqual({ desconto: 49.99, frete: 0, origem: "diferenca" });
    const v = valoresOrcamento(COSTA, { total: 844, desconto: a.desconto });
    expect(v).toMatchObject({ bruto: 893.99, desconto: 49.99, total: 844, diferenca: 0 });
  });
  it("desconto lido no arquivo vale mais que a diferença", () => {
    expect(ajustesLidos(COSTA, { valor_total: 844, valor_desconto: 30 })).toEqual({ desconto: 30, frete: 0, origem: "lido" });
  });
  it("frete soma no total do orçamento", () => {
    const v = valoresOrcamento([IT("peca", 2, 50)], { desconto: 10, frete: 25 });
    expect(v).toMatchObject({ bruto: 100, desconto: 10, frete: 25, total: 115 });
    expect(ajustesLidos([IT("peca", 2, 50)], { valor_total: 125, valor_frete: 25 })).toEqual({ desconto: 0, frete: 25, origem: null });
  });
  it("total impresso maior não vira frete sozinho, só como sugestão", () => {
    expect(ajustesLidos([IT("peca", 1, 100)], { valor_total: 130 })).toEqual({ desconto: 0, frete: 0, origem: null });
    expect(sugestaoAjuste({ desconto: 0, frete: 0, diferenca: 30, bruto: 100 })).toEqual({ campo: "frete", valor: 30 });
    expect(sugestaoAjuste({ desconto: 0, frete: 0, diferenca: -20, bruto: 100 })).toEqual({ campo: "desconto", valor: 20 });
  });
  it("desconto não pode passar do valor das peças e serviços nem ser negativo", () => {
    expect(validarAjustes(100, 120, 0)).toMatch(/maior/);
    expect(validarAjustes(100, -1, 0)).toMatch(/negativos/);
    expect(validarAjustes(100, 100, 10)).toBeNull();
  });
  it("ordem de compra: total = peças + serviços − desconto + frete", () => {
    expect(totaisOrdemCompra(COSTA, 49.99, 15)).toEqual({ pecas: 694, servicos: 199.99, bruto: 893.99, desconto: 49.99, frete: 15, total: 859 });
  });
});

describe("indicadores de desconto e frete aprovados", () => {
  const oc = (id, mes, fornecedor, bruto, desconto, frete, status = "aberta", emitida = true) =>
    ({ id, numero: 1, contract_id: null, status, oc_emitida_em: emitida ? `${mes}-10T12:00:00Z` : null, fornecedor, bruto, desconto, frete });
  const r = indicadoresDescontoFrete([
    oc("a", "2026-10", "Costa", 1000, 100, 0), oc("b", "2026-11", "Costa", 500, 0, 50), oc("c", "2026-11", "JMM", 500, 25, 0),
    oc("d", "2026-11", "JMM", 900, 90, 30, "cancelada"), oc("e", "2026-11", "JMM", 400, 40, 0, "aberta", false),
  ]);
  it("conta só ordens de compra emitidas de O.S. não canceladas", () => {
    expect(r.totais).toMatchObject({ os: 3, bruto: 2000, desconto: 125, frete: 50, liquido: 1925, comDesconto: 2, comFrete: 1, descontoMedio: 62.5, freteMedio: 50 });
    expect(r.totais.pctDesconto).toBeCloseTo(0.0625);
    expect(r.totais.pctFrete).toBeCloseTo(0.025);
  });
  it("separa por mês de emissão e por fornecedor", () => {
    expect(r.porMes.map((m) => [m.mes, m.desconto, m.frete])).toEqual([["2026-10", 100, 0], ["2026-11", 25, 50]]);
    expect(r.porFornecedor.map((f) => [f.fornecedor, f.desconto, f.frete])).toEqual([["Costa", 100, 50], ["JMM", 25, 0]]);
    expect(r.lista.map((o) => o.id).sort()).toEqual(["a", "b", "c"]);
    expect(r.lista.at(-1).id).toBe("a");
  });
});
