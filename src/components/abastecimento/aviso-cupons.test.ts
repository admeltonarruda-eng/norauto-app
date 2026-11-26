import { expect, it } from "vitest";
import { tipoAvisoCupons } from "./aviso-cupons";

it("mostra atenção quando há falhas parciais na importação manual", () => {
  expect(tipoAvisoCupons(1)).toBe("warning");
  expect(tipoAvisoCupons(3)).toBe("warning");
});
it("mantém sucesso quando não há falhas", () => {
  expect(tipoAvisoCupons(0)).toBe("success");
});