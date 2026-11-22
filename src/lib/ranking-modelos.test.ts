import { describe, expect, it } from "vitest";
import { linhaDoTempoPlaca, rankingPorModelo } from "./ranking-modelos";

const l = (placa: string, data: string, km: number, litros: number) => ({ placa, veiculo_id: placa, data, km, litros, valor_total: litros * 6, combustivel: "DIESEL" });

describe("ranking por modelo", () => {
  it("ordena da melhor para a pior média km/l", () => {
    const r = rankingPorModelo([l("A", "2026-01-01", 0, 50), l("A", "2026-01-10", 500, 50), l("B", "2026-01-01", 0, 50), l("B", "2026-02-10", 1000, 50)],
      (id) => (id === "A" ? "Hilux" : "Sprinter"));
    expect(r.map((x) => x.modelo)).toEqual(["Sprinter", "Hilux"]);
    expect(r[0]!.kml).toBe(20);
    expect(r[0]!.litrosMes).toBe(50);
  });
  it("km/l de cada abastecimento usa o km desde o anterior", () => {
    const t = linhaDoTempoPlaca([l("A", "2026-01-10", 400, 40), l("A", "2026-01-01", 0, 50)]);
    expect(t[0]!.kml).toBeNull();
    expect(t[1]!.kml).toBe(10);
  });
});
