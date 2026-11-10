import { describe, it, expect } from "vitest";
import { checarAbastecimentos } from "./abastecimento-auditoria";
const r = (id, data, litros, valor, km = null) => ({ id, placa: "ABC1D23", data, litros, valor_total: valor, km, posto_id: null });
const hist = [r("h1", "2026-10-01", 50, 300, 1000), r("h2", "2026-10-08", 52, 312, 1500), r("h3", "2026-10-15", 48, 288, 2000)];
describe("checarAbastecimentos", () => {
  it("marca duplicidade de placa+data+litros", () => {
    expect(checarAbastecimentos([r("n", "2026-10-08", 52, 312)], hist).some((a) => a.tipo === "duplicidade")).toBe(true);
  });
  it("marca preço por litro fora de 15% da mediana", () => {
    expect(checarAbastecimentos([r("n", "2026-10-20", 50, 400, 2500)], hist).map((a) => a.tipo)).toEqual(["preco"]);
  });
  it("marca km menor que o anterior", () => {
    expect(checarAbastecimentos([r("n", "2026-10-20", 50, 300, 1800)], hist).map((a) => a.tipo)).toEqual(["km"]);
  });
  it("registro normal não gera achado", () => {
    expect(checarAbastecimentos([r("n", "2026-10-22", 50, 300, 2500)], hist)).toEqual([]);
  });
});
