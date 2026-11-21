import { describe, it, expect } from "vitest";
import { relatorioConsumo } from "./consumo-os";
const ab = (v: string, data: string, km: number, litros: number) => ({ veiculo_id: v, placa: v.toUpperCase(), data, km, litros, valor_total: litros * 6, combustivel: "DIESEL" });
const veics = new Map([["a", { placa: "A", modelo: "HILUX" }], ["b", { placa: "B", modelo: "HILUX" }], ["c", { placa: "C", modelo: "HILUX" }]]);
describe("consumo por veículo", () => {
  const abast = [ab("a", "2026-01-01", 1000, 50), ab("a", "2026-01-10", 2000, 100), ab("b", "2026-01-01", 1000, 50), ab("b", "2026-01-10", 2000, 100), ab("c", "2026-01-01", 1000, 50), ab("c", "2026-01-10", 1500, 100)];
  const os = [{ veiculo_id: "a", km_abertura: 1000, km_fechamento: 1010 }, { veiculo_id: "a", km_abertura: 1990, km_fechamento: 2000 }, { veiculo_id: "b", km_abertura: 1000, km_fechamento: 1500 }];
  const r = relatorioConsumo(abast, os, veics);
  const de = (p: string) => r.find((x) => x.placa === p)!;
  it("km/l e km das O.S.", () => { expect(de("A").kml).toBe(10); expect(de("A").kmOs).toBe(1000); expect(de("A").alertas).toEqual([]); });
  it("destaca consumo pior que o modelo", () => expect(de("C").alertas).toContain("Consumo pior que a média do modelo"));
  it("destaca km das O.S. divergente (>10%)", () => expect(de("B").alertas).toContain("Km das O.S. diferente do km dos abastecimentos"));
  it("sem 2 leituras nas O.S. não compara", () => expect(de("C").kmOs).toBeNull());
});
