import { describe, expect, it } from "vitest";
import { MIN_ORCAMENTOS, acimaDoMenor, normalizarItens, pecasSemFoto, totaisCompra, validarEscolha, valoresOrcamento } from "./os-compra";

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
    expect(v).toEqual({ pecas: 100, servicos: 0, total: 100, diferenca: 10 });
    expect(valoresOrcamento([], { pecas: 300, servicos: 200 })).toEqual({ pecas: 300, servicos: 200, total: 500, diferenca: 0 });
  });
  it("aponta peça trocada sem foto de antes ou de depois", () => {
    const itens = [{ id: "p1", tipo: "peca", descricao: "Pastilha" }, { id: "p2", tipo: "peca", descricao: "Disco" }, { id: "s1", tipo: "servico", descricao: "MO" }];
    const fotos = [{ id: "f1", momento: "antes", compra_item_id: "p1" }, { id: "f2", momento: "depois", compra_item_id: "p1" }, { id: "f3", momento: "antes", compra_item_id: "p2" }];
    expect(pecasSemFoto(itens, fotos)).toEqual([{ id: "p2", descricao: "Disco", antes: true, depois: false }]);
  });
});
