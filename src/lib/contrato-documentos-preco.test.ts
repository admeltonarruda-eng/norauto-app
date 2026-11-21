import { describe, it, expect } from "vitest";
import { precoEsperado, divergenciasPreco } from "./contrato-documentos";
describe("preço na medição", () => {
  it("usa preço do aditivo a partir da vigência", () => {
    const q = { preco_unitario: 3300, preco_unitario_aditivo: 3500, vigencia_competencia: "DEZ/2026" };
    expect(precoEsperado(q, "2026-11")).toBe(3300);
    expect(precoEsperado(q, "2026-12")).toBe(3500);
  });
  it("avisa quando preço lançado difere", () => {
    expect(divergenciasPreco([{ quantidade: 1, valor: 3300, esperado: 3300 }])).toHaveLength(0);
    expect(divergenciasPreco([{ quantidade: 2, valor: 7000, esperado: 3300 }])[0]?.lancado).toBe(3500);
    expect(divergenciasPreco([{ quantidade: 0, valor: 0, esperado: 2.5 }])).toHaveLength(0);
  });
});
