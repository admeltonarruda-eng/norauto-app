import { describe, expect, test } from "bun:test";
import { custoPorVeiculo, categoriaFrota } from "./custo-veiculo";

const A = (placa, data, km, litros, valor) => ({ placa, data, km, litros, valor_total: valor });
describe("custo por veículo", () => {
  const ab = [A("AAA1", "2026-11-01", 1000, 50, 300), A("AAA1", "2026-11-10", 1300, 50, 300), A("BBB2", "2026-11-02", 500, 20, 100), A("BBB2", "2026-11-09", 600, 20, 100)];
  const lc = [
    { data: "2026-11-05", tipo: "saida", valor: 400, finalidade_norm: "MANUTENCAO PREVENTIVA" },
    { data: "2026-11-05", tipo: "saida", valor: 999, finalidade_norm: "COMBUSTIVEIS" },
    { data: "2026-11-05", tipo: "entrada", valor: 5000, finalidade_norm: "LOCACAO VEICULO" },
  ];
  const r = custoPorVeiculo(ab, lc, "2026-11-01", "2026-11-10");
  test("rateia custo do caixa pela km rodada", () => {
    const a = r.veiculos.find((v) => v.placa === "AAA1");
    expect(a.km).toBe(300);
    expect(a.rateioCaixa).toBe(300); // 400 × 300/400
  });
  test("combustível do caixa não é somado de novo", () => {
    expect(r.total).toBe(800 + 400);
    expect(r.caixa.combustivel).toBe(999);
  });
  test("custo diário divide pelos dias do período", () => {
    expect(r.dias).toBe(10);
    expect(r.custoDia).toBe(120);
  });
  test("categorias", () => {
    expect(categoriaFrota("LEASING JUROS")).toBe("financiamento");
    expect(categoriaFrota("SALARIO")).toBeNull();
  });
});
