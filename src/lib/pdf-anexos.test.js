import { describe, expect, it } from "vitest";
import { paginasDosAnexos } from "./pdf-anexos";

describe("paginasDosAnexos (anexos sem página de índice)", () => {
  it("o 1º anexo começa logo depois do relatório e os seguintes em sequência", () => {
    const r = paginasDosAnexos(6, [{ chave: "a", paginas: [0] }, { chave: "b", paginas: [0, 1] }, { chave: "c", paginas: [0] }]);
    expect(r.inicio).toEqual({ a: 7, b: 8, c: 10 });
    expect(r.total).toBe(10);
  });
  it("páginas em branco descartadas não contam", () => {
    const r = paginasDosAnexos(5, [{ chave: "a", paginas: [0, 2] }, { chave: "b", paginas: [1] }]);
    expect(r.inicio.b).toBe(8);
    expect(r.total).toBe(8);
  });
  it("arquivo repetido aponta para a página do original", () => {
    const r = paginasDosAnexos(4, [{ chave: "orc", paginas: [0] }], { "doc:nf:x": "orc" });
    expect(r.inicio["doc:nf:x"]).toBe(5);
  });
});
