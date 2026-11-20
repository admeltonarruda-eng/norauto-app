import { describe, expect, it } from "vitest";
import { dividirColunas } from "./tabelas-padrao";
describe("dividirColunas", () => {
  it("move o excedente acima de 7 e as marcadas para o detalhe", () => {
    const cols = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, ...(i === 0 ? { detalhe: true } : {}) }));
    const r = dividirColunas(cols);
    expect(r.visiveis.map((c) => c.id)).toEqual(["c1","c2","c3","c4","c5","c6","c7"]);
    expect(r.detalhe.map((c) => c.id)).toEqual(["c8","c0"]);
  });
});
