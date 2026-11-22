import { describe, it, expect } from "vitest";
import { correcaoPeloCupom, type ItemComp } from "./cupom-correcao";
const base = (o: Partial<Record<string, [string, string, string]>>): ItemComp[] =>
  Object.entries({ Placa: ["ABC1D23", "ABC1D23", "ok"], Data: ["2026-11-10", "2026-11-10", "ok"], Litros: ["100,000", "100,000", "ok"], "Valor total (R$)": ["700,00", "700,00", "ok"], Combustível: ["DIESEL S10", "DIESEL", "ok"], ...o })
    .map(([campo, [cupom, lancamento, status]]) => ({ campo, cupom, lancamento, status }));
describe("correção pelo cupom", () => {
  it("corrige valor em R$ quando placa e data batem", () => {
    expect(correcaoPeloCupom(base({ "Valor total (R$)": ["710,50", "700,00", "divergente"] }), true)?.valor).toBe(710.5);
  });
  it("não corrige se a data diverge", () => {
    expect(correcaoPeloCupom(base({ Data: ["2025-11-10", "2026-11-10", "divergente"], "Valor total (R$)": ["710,50", "700,00", "divergente"] }), true)).toBeNull();
  });
  it("não corrige cupom com rasura", () => {
    expect(correcaoPeloCupom(base({ Litros: ["90,000", "100,000", "divergente"] }), true, ["sinal de rasura"])).toBeNull();
  });
});
