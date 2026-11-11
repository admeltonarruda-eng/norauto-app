import { describe, expect, test } from "bun:test";
import { kmMaximoPorVeiculo } from "./hodometro";

describe("hodômetro na importação", () => {
  test("grava o maior km de cada veículo, mesmo fora de ordem", () => {
    const m = kmMaximoPorVeiculo([
      { veiculo_id: "a", km: 200 }, { veiculo_id: "a", km: 150 }, { veiculo_id: "b", km: 90 },
    ]);
    expect(m.get("a")).toBe(200);
    expect(m.get("b")).toBe(90);
  });
  test("ignora linhas sem veículo ou sem km", () => {
    const m = kmMaximoPorVeiculo([{ veiculo_id: null, km: 500 }, { veiculo_id: "c", km: null }]);
    expect(m.size).toBe(0);
  });
});
