import { describe, it, expect } from "vitest";
import { GUIAS, guiaConcluido } from "./guia-sistema";
describe("guia", () => {
  it("chaves únicas", () => expect(new Set(GUIAS.map((g) => g.chave)).size).toBe(GUIAS.length));
  it("versão antiga não conta como concluído", () => {
    const g = { ...GUIAS[0], versao: 2 };
    expect(guiaConcluido(g, [{ guia: g.chave, versao: 1 }])).toBe(false);
    expect(guiaConcluido(g, [{ guia: g.chave, versao: 2 }])).toBe(true);
  });
});
