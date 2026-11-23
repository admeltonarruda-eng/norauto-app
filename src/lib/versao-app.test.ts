import { describe, expect, it } from "vitest";
import { scriptsDoHtml, versaoDesatualizada } from "./versao-app";
describe("verificação de versão", () => {
  const novo = scriptsDoHtml('<script src="/assets/index-NOVO.js"></script><link rel="modulepreload" href="/assets/x-1.js">');
  it("script novo publicado = desatualizada", () => expect(versaoDesatualizada(["/assets/index-VELHO.js", "/assets/x-1.js"], novo)).toBe(true));
  it("mesmos scripts = atualizada", () => expect(versaoDesatualizada(["/assets/index-NOVO.js", "/assets/x-1.js"], novo)).toBe(false));
  it("sem scripts com hash (dev) nunca acusa", () => expect(versaoDesatualizada([], novo)).toBe(false));
});
