import { describe, expect, it } from "vitest";
import { numeroEdicao } from "./revisao-precos-edicao";
import { automaticos, revisarPrecos, type LancRevisao } from "./abastecimento-precos";
const linha = (extra: Partial<LancRevisao> = {}): LancRevisao => ({ id: "teste", placa: "ABC1D23", data: "2026-11-13", km: null, litros: 40690, valor_total: 284.42, combustivel: null, posto: null, ...extra });
describe("edição e revisão segura", () => {
  it("aceita decimais BR e rejeita vazio/infinito/texto", () => {
    expect(numeroEdicao("40,690")).toBe(40.69);
    expect(numeroEdicao("1.284,42")).toBe(1284.42);
    expect(numeroEdicao("284.42")).toBe(284.42);
    for (const x of ["", " ", "Infinity", "NaN", "1,2,3", "1.234.56"]) expect(numeroEdicao(x)).toBeNull();
  });
  it("sem produto e referência não inventa correção automática para a imagem", () => {
    const achados = revisarPrecos([linha()]);
    expect(achados).toHaveLength(1);
    expect(achados[0].sugestao).toBeNull();
    expect(automaticos(achados)).toEqual([]);
  });
  it("não corrige registro validado pelo fornecedor", () => {
    expect(revisarPrecos([linha({ litros: 1, valor_total: 90, combustivel: "ARLA", validado_fornecedor_em: "2026-11-14" })])).toEqual([]);
  });
  it("não gera sugestões numéricas inválidas", () => {
    for (const valor_total of [NaN, Infinity]) expect(revisarPrecos([linha({ valor_total })])).toEqual([]);
  });
});
