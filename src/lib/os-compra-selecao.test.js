import { describe, expect, it } from "vitest";
import { ajustesPropostos, gruposOrdemCompra, numeroOc, resumoSelecao, validarSelecao } from "./os-compra";

const it_ = (descricao, valor_unitario, tipo = "peca", quantidade = 1) => ({ tipo, codigo: null, descricao, quantidade, unidade: "UN", valor_unitario });
// Cotação real da O.S. 9 (simplificada): A sem desconto, B com desconto de R$ 50, C sem itens.
const A = { id: "a", fornecedor: "PRIME", created_at: "2026-11-10T10:00", escolhido: false, valor_pecas: 300, valor_servicos: 0, valor_total: 300, valor_desconto: 0, valor_frete: 0,
  itens: [it_("Filtro de óleo", 100), it_("Filtro de ar", 200)] };
const B = { id: "b", fornecedor: "COSTA", created_at: "2026-11-10T11:00", escolhido: false, valor_pecas: 300, valor_servicos: 200, valor_total: 470, valor_desconto: 50, valor_frete: 20,
  itens: [it_("Filtro de óleo", 80), it_("Filtro de ar", 220), it_("Mão de obra", 200, "servico")] };
const C = { id: "c", fornecedor: "NORTE", created_at: "2026-11-10T12:00", escolhido: false, valor_pecas: 250, valor_servicos: 0, valor_total: 250, valor_desconto: 0, valor_frete: 0, itens: [] };
const orcs = [A, B, C];

describe("seleção de orçamento completo ou parcial", () => {
  it("parcial: soma só os itens marcados, desconto proporcional e frete integral", () => {
    // B: 80 + 200 = 280 de 500 → desconto 50 × 280/500 = 28; frete 20.
    expect(ajustesPropostos(B, [0, 2])).toEqual({ bruto: 280, desconto: 28, frete: 20, total: 272 });
  });
  it("completo: leva o desconto e o frete do orçamento inteiro", () => {
    expect(ajustesPropostos(B, [0, 1, 2])).toEqual({ bruto: 500, desconto: 50, frete: 20, total: 470 });
  });
  it("orçamento sem itens entra inteiro", () => {
    expect(ajustesPropostos(C, [])).toEqual({ bruto: 250, desconto: 0, frete: 0, total: 250 });
  });
  it("mantém desconto e frete já ajustados quando a seleção aprovada não mudou", () => {
    const aprovado = { ...B, escolhido: true, itens_aprovados: [0, 2], oc_desconto: 30, oc_frete: 0 };
    expect(ajustesPropostos(aprovado, [2, 0])).toMatchObject({ desconto: 30, frete: 0, total: 250 });
  });
  it("dois fornecedores: uma OC para cada, numeradas pela ordem de lançamento", () => {
    const r = resumoSelecao(orcs, { b: [2], a: [0] }, 37);
    expect(r.fornecedores.map((f) => [f.orc.id, f.oc, f.aprovacao])).toEqual([["a", "OC-37-1", "parcial"], ["b", "OC-37-2", "parcial"]]);
    // A: 100; B: 200 − 20 (desconto proporcional) + 20 frete = 200 → 300.
    expect(r.total).toBe(300);
    expect(numeroOc(37, 1, 1)).toBe("OC-37");
  });
  it("total aprovado acima do menor orçamento (R$ 250) exige justificativa", () => {
    const sel = { a: [0], b: [2] };
    expect(resumoSelecao(orcs, sel).acima).toEqual({ valor: 50, pct: 0.2 });
    expect(validarSelecao(orcs, sel, "")).toMatch(/justificativa/);
    expect(validarSelecao(orcs, sel, "Mão de obra com garantia")).toBeNull();
  });
  it("compra dividida mais barata que o menor orçamento não exige justificativa", () => {
    expect(validarSelecao(orcs, { a: [0], b: [0] }, "")).toBeNull(); // 100 + (80 − 8 + 20) = 192
  });
  it("exige 3 orçamentos e pelo menos um item marcado", () => {
    expect(validarSelecao([A, B], { a: [0] }, "x")).toMatch(/pelo menos 3/);
    expect(validarSelecao(orcs, { a: [] }, "x")).toMatch(/pelo menos um item/);
    expect(validarSelecao(orcs, {}, "")).toBeNull(); // retirar a aprovação
  });
  it("avisa item igual escolhido em dois fornecedores", () => {
    expect(resumoSelecao(orcs, { a: [0], b: [0] }).repetidos).toEqual(["FILTRO DE OLEO"]);
  });
});

describe("ordem de compra por fornecedor", () => {
  it("separa os itens por fornecedor aprovado, cada um com seu desconto e frete, e soma tudo", () => {
    const aprov = [{ ...A, escolhido: true, itens_aprovados: [0], oc_numero: "OC-9-1", oc_desconto: 0, oc_frete: 0 },
      { ...B, escolhido: true, itens_aprovados: [2], oc_numero: "OC-9-2", oc_desconto: 20, oc_frete: 20 }, C];
    const itens = [{ ...it_("Filtro de óleo", 100), orcamento_id: "a" }, { ...it_("Mão de obra", 200, "servico"), orcamento_id: "b" }, { ...it_("Abraçadeira", 10), orcamento_id: null }];
    const g = gruposOrdemCompra(itens, aprov, { desconto: 999, frete: 999 });
    expect(g.grupos.map((x) => [x.orc?.oc_numero ?? "avulso", x.total])).toEqual([["OC-9-1", 100], ["OC-9-2", 200], ["avulso", 10]]);
    expect(g.totais).toEqual({ pecas: 110, servicos: 200, bruto: 310, desconto: 20, frete: 20, total: 310 });
  });
  it("sem fornecedor aprovado, os itens lançados à mão usam o desconto e o frete da O.S.", () => {
    const g = gruposOrdemCompra([{ ...it_("Correia", 100), orcamento_id: null }], orcs, { desconto: 10, frete: 5 });
    expect(g.totais.total).toBe(95);
  });
});
