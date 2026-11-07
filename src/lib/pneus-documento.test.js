import { describe, expect, it } from "bun:test";
import { validarDocumentoValor } from "./pneus";
describe("valor de pneu exige NF e OC", () => {
  it("sem valor não exige", () => expect(validarDocumentoValor(0, "", "")).toBeNull());
  it("valor sem NF bloqueia", () => expect(validarDocumentoValor(1500, "", "OC1")).toMatch(/NF/));
  it("valor sem OC bloqueia", () => expect(validarDocumentoValor(1500, "123", " ")).toMatch(/OC/));
  it("valor com NF e OC passa", () => expect(validarDocumentoValor(1500, "123", "OC1")).toBeNull());
});
