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
import { situacaoGuias } from "./guia-sistema";
describe("situação dos guias", () => {
  it("separa refazer (versão antiga) de pendentes (nunca feitos)", () => {
    const g = GUIAS[0];
    const s = situacaoGuias([{ guia: g.chave, versao: g.versao - 1 }]);
    expect(s.refazer.map((x) => x.chave)).toEqual([g.chave]);
    expect(s.pendentes.length).toBe(GUIAS.length - 1);
  });
  it("concluído na versão atual não aparece", () => {
    const s = situacaoGuias(GUIAS.map((g) => ({ guia: g.chave, versao: g.versao })));
    expect(s.refazer.length + s.pendentes.length).toBe(0);
  });
});
