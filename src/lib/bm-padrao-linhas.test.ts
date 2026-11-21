import { describe, it, expect } from "vitest";

import { codigosItensQqp, codigoItemValido, compararCodigoItem, valorPorExtenso } from "./bm-padrao";
describe("linhas do QQP no padrão BMM", () => {
  it("aceita contrato 10/20 e aditivos 10.10, 20.20", () => {
    for (const c of ["10", "20", "120", "10.10", "20.20", "30.10"]) expect(codigoItemValido(c)).toBe(true);
    for (const c of ["1", "15", "10.5", "0", "abc"]) expect(codigoItemValido(c)).toBe(false);
  });
  it("numera fora do padrão em 10, 20… sem repetir", () => {
    expect(codigosItensQqp(["1", "20", null])).toEqual(["10", "20", "30"]);
  });
  it("ordena contrato antes do 1º e do 2º aditivo", () => {
    expect(["20.10", "10.20", "20", "10", "10.10"].sort(compararCodigoItem)).toEqual(["10", "20", "10.10", "10.20", "20.10"]);
  });
  it("escreve o valor por extenso", () => {
    expect(valorPorExtenso(3300)).toBe("três mil e trezentos reais");
    expect(valorPorExtenso(118800)).toBe("cento e dezoito mil e oitocentos reais");
  });
});
