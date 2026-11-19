import { describe, it, expect } from "vitest";
import { custoPorTomador } from "./epi";

describe("custo por cliente", () => {
  const colaboradores = [{ id: "a", tomador: "Artemyn" }, { id: "b", tomador: null }];
  const itens = [{ id: "bota", custo_unitario: 80 }, { id: "camisa", custo_unitario: 30 }];
  it("soma quantidade × preço, separa EPI e uniforme e ignora anuladas", () => {
    const r = custoPorTomador({ colaboradores, itens, entregas: [
      { colaborador_id: "a", item_id: "bota", categoria: "epi", quantidade: 1 },
      { colaborador_id: "a", item_id: "camisa", categoria: "uniforme", quantidade: 3 },
      { colaborador_id: "a", item_id: "bota", categoria: "epi", quantidade: 5, anulada_em: "2026-01-01" },
    ] });
    expect(r[0]).toMatchObject({ tomador: "ARTEMYN", linhas: 2, pecas: 4, epi: 80, uniforme: 90, total: 170 });
  });
  it("usa o custo gravado na entrega antes do preço atual do item", () => {
    const r = custoPorTomador({ colaboradores, itens, entregas: [{ colaborador_id: "a", item_id: "bota", categoria: "epi", quantidade: 2, custo_unitario: 50 }] });
    expect(r[0].total).toBe(100);
  });
  it("conta linhas sem custo sem somar valor", () => {
    const r = custoPorTomador({ colaboradores, itens: [], entregas: [{ colaborador_id: "b", item_id: "x", categoria: "epi", quantidade: 1 }] });
    expect(r[0]).toMatchObject({ linhas: 1, semCusto: 1, total: 0 });
  });
});
