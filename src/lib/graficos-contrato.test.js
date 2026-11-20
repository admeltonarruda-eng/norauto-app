import { describe, expect, it } from "vitest";
import { ordenarComOutros, podePizza, tipoPara, violacoes } from "./graficos-contrato";

describe("contrato de gráficos", () => {
  it("pizza só com até 3 fatias e uma acima de 50%", () => {
    expect(podePizza([60, 30, 10])).toBe(true);
    expect(podePizza([40, 30, 30])).toBe(false);
    expect(podePizza([70, 10, 10, 10])).toBe(false);
  });
  it("composição fora da regra vira barra empilhada", () => {
    expect(tipoPara("composicao", [25, 25, 25, 25])).toBe("barra_empilhada");
    expect(tipoPara("comparar")).toBe("barras_horizontais");
  });
  it("mais de 6 categorias agrupa em Outros", () => {
    const r = ordenarComOutros([1, 2, 3, 4, 5, 6, 7, 8].map((v) => ({ name: `c${v}`, value: v })));
    expect(r).toHaveLength(6);
    expect(r[0]).toEqual({ name: "c8", value: 8 });
    expect(r[5]).toEqual({ name: "Outros", value: 6 });
  });
  it("aponta escala dupla sem rótulo, barra sem zero e mais de 6 séries", () => {
    const v = violacoes({ tipo: "barras", series: 7, baseZero: false, escalaDupla: true, titulo: "Quanto?", unidade: "R$", fonte: "x" });
    expect(v).toEqual(["Barra sem base zero", "Escala dupla sem rótulo explícito", "Mais de 6 séries visíveis"]);
  });
});
