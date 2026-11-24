import { describe, it, expect } from "vitest";
import { classificarProduto, chaveNomeProduto } from "./produto-padrao";
describe("classificação de produto do fornecedor", () => {
  it("nome desconhecido fica não reconhecido", () => expect(classificarProduto("COMBUSTIVEL X", new Map())).toEqual({ padrao: null, origem: "nao_reconhecido" }));
  it("classificado uma vez vale para qualquer grafia igual de qualquer fornecedor", () => {
    const m = new Map([[chaveNomeProduto("Combustivel X."), "Diesel S10"]]);
    expect(classificarProduto("COMBUSTÍVEL  X", m)).toEqual({ padrao: "Diesel S10", origem: "aprendido" });
  });
  it("nome conhecido segue a regra", () => expect(classificarProduto("OLEO DIESEL B S10.", new Map()).padrao).toBe("Diesel S10"));
});
