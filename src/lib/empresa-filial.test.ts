import { describe, expect, it } from "vitest";
import { empresaDoCnpj, noEscopoEmpresa } from "./empresa-filial";
describe("empresa por filial", () => {
  it("raiz 83.368.837 é NRT", () => expect(empresaDoCnpj("83.368.837/0005-49")).toBe("NRT"));
  it("raiz 30.181.350 é LOG", () => expect(empresaDoCnpj("30.181.350/0001-62")).toBe("LOG"));
  it("sem filial só entra no consolidado", () => { expect(noEscopoEmpresa("NRT", null)).toBe(false); expect(noEscopoEmpresa("TODAS", null)).toBe(true); });
});
