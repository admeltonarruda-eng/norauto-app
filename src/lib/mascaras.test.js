import { describe, it, expect } from "vitest";
import { mascaraCpf, mascaraCnpj, mascaraDocumento, mascaraTelefone } from "./mascaras";
describe("mascaras", () => {
  it("cnpj no formato gravado", () => expect(mascaraCnpj("08242293000125")).toBe("08.242.293/0001-25"));
  it("cpf", () => expect(mascaraCpf("12345678901")).toBe("123.456.789-01"));
  it("documento escolhe cpf ou cnpj", () => { expect(mascaraDocumento("123.456.789-01")).toBe("123.456.789-01"); expect(mascaraDocumento("54474245000180")).toBe("54.474.245/0001-80"); });
  it("telefone celular e fixo", () => { expect(mascaraTelefone("91988887766")).toBe("(91) 98888-7766"); expect(mascaraTelefone("9132221111")).toBe("(91) 3222-1111"); });
});
