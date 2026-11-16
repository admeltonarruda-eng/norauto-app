import { describe, expect, test } from "bun:test";
import { conferirNf, valorEsperado } from "./nf-os";
const oc = { fornecedor: "X", cnpj: "12.345.678/0001-90", valor_pecas: 898, valor_servicos: 300, valor_total: 1150 };
const nf = { tipo: "produto", numero: "1", serie: "1", emissao: "2026-11-10", chave: "1".repeat(44), emitente: "X", cnpj_emitente: "12345678000190", valor_total: 898, valor_produtos: 898, valor_servicos: null, vencimento: null, condicao_pagamento: null };
describe("NF da O.S.", () => {
  test("produto compara com peças, serviço com mão de obra", () => {
    expect(valorEsperado("produto", oc)).toBe(898);
    expect(valorEsperado("servico", oc)).toBe(300);
    expect(valorEsperado("servico", { ...oc, valor_pecas: 0, valor_total: 300 })).toBe(300);
  });
  test("valor igual confere", () => expect(conferirNf(nf, "produto", oc).some((a) => a.nivel === "erro")).toBe(false));
  test("valor diferente é erro", () => expect(conferirNf({ ...nf, valor_total: 900 }, "produto", oc).some((a) => a.nivel === "erro" && a.texto.includes("difere"))).toBe(true));
  test("nota única de serviço com o total da OC confere", () => {
    const a = conferirNf({ ...nf, tipo: "servico", chave: null, valor_total: 1150 }, "servico", oc);
    expect(a.some((i) => i.nivel === "erro")).toBe(false);
    expect(a.some((i) => i.texto.includes("Nota única"))).toBe(true);
  });
  test("serviço com valor que não é nem mão de obra nem total é erro", () => expect(conferirNf({ ...nf, tipo: "servico", valor_total: 1000 }, "servico", oc).some((a) => a.nivel === "erro")).toBe(true));
  test("CNPJ diferente é erro", () => expect(conferirNf({ ...nf, cnpj_emitente: "99999999000199" }, "produto", oc).some((a) => a.nivel === "erro" && a.texto.includes("CNPJ"))).toBe(true));
});
