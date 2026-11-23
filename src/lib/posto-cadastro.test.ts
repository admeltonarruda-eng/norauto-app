import { describe, it, expect } from "vitest";
import { cnpjPostoValido, camposIncompletos } from "./posto-cadastro";
describe("cadastro de posto", () => {
  it("aceita CNPJ válido e recusa incompleto ou com dígito errado", () => {
    expect(cnpjPostoValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjPostoValido("59.068.191/400")).toBe(false);
    expect(cnpjPostoValido("11.222.333/0001-82")).toBe(false);
  });
  it("pré-cadastro conta como fornecedor incompleto", () => {
    expect(camposIncompletos({ fornecedor: "PRÉ-CADASTRO — completar CNPJ", cnpj: "", contrato: "1", inicio: "2026-01-01", fim: "2026-12-31" })).toEqual(["fornecedor", "cnpj"]);
  });
});
