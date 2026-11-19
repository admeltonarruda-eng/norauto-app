import { describe, expect, test } from "bun:test";
import { custoPorVeiculo, categoriaFrota } from "./custo-veiculo";

const A = (placa, data, km, litros, valor) => ({ placa, data, km, litros, valor_total: valor, combustivel: "DIESEL" });
const ab = [A("AAA1A11", "2026-10-30", 1000, 50, 300), A("AAA1A11", "2026-11-05", 1300, 50, 300), A("BBB2B22", "2026-10-31", 500, 20, 100), A("BBB2B22", "2026-11-06", 600, 20, 100)];
const caixa = (v, f) => ({ data: "2026-11-05", tipo: "saida", valor: v, finalidade_norm: f });
const veiculos = [{ id: "v1", placa: "AAA-1A11" }, { id: "v2", placa: "BBB2B22" }, { id: "v3", placa: "CCC3C33" }];

describe("custo por veículo", () => {
  test("km parte do último abastecimento anterior ao período", () => {
    const r = custoPorVeiculo(ab, [], "2026-11-01", "2026-11-10");
    expect(r.veiculos.find((v) => v.placa === "AAA1A11").km).toBe(300);
  });
  test("caixa rateia só a manutenção que as OCs não explicam", () => {
    const r = custoPorVeiculo(ab, [caixa(500, "MANUTENCAO PREVENTIVA")], "2026-11-01", "2026-11-10", { veiculos, os: [{ veiculo_id: "v1", data: "2026-11-03", total: 100 }] });
    expect(r.manutencaoCaixaSemOs).toBe(400);
    expect(r.diferencaOsCaixa).toBe(400);
    const a = r.veiculos.find((v) => v.placa === "AAA1A11");
    expect(a.manutencaoOs).toBe(100);
    expect(a.rateioCaixa).toBe(300); // 400 × 300/400 km
  });
  test("total da frota = soma dos veículos; combustível do caixa não soma de novo", () => {
    const r = custoPorVeiculo(ab, [caixa(400, "LEASING JUROS"), caixa(999, "COMBUSTIVEIS")], "2026-11-01", "2026-11-10");
    expect(r.total).toBe(400 + 400);
    expect(r.veiculos.reduce((s, v) => s + v.total, 0)).toBe(r.total);
    expect(r.caixa.combustivel).toBe(999);
  });
  test("veículo sem abastecimento mas com O.S. aparece", () => {
    const r = custoPorVeiculo(ab, [], "2026-11-01", "2026-11-10", { veiculos, os: [{ veiculo_id: "v3", data: "2026-11-02", total: 250 }] });
    expect(r.veiculos.find((v) => v.placa === "CCC3C33").total).toBe(250);
  });
  test("hodômetro implausível não infla a km", () => {
    const r = custoPorVeiculo([...ab, A("AAA1A11", "2026-11-08", 281042, 40, 240)], [], "2026-11-01", "2026-11-10");
    expect(r.veiculos.find((v) => v.placa === "AAA1A11").km).toBeLessThan(2000);
  });
  test("custo diário divide pelos dias", () => {
    const r = custoPorVeiculo(ab, [], "2026-11-01", "2026-11-10");
    expect(r.custoDia).toBe(40);
  });
  test("categorias", () => { expect(categoriaFrota("SALARIO")).toBeNull(); });
});
