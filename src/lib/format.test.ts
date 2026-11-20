import { describe, it, expect } from "vitest";
import { brlValor, formatMoney, formatPercent, formatNumber } from "./format";
const n = (s: string) => s.replace(/\u00a0/g, " ");
describe("padrão de exibição", () => {
  it("R$ mantém centavos com até 3 casas", () => {
    expect(n(brlValor(12345))).toBe("R$ 12.345,00");
    expect(n(brlValor(6.52))).toBe("R$ 6,52");
    expect(n(brlValor(6.525))).toBe("R$ 6,525");
    expect(n(brlValor(1.23456))).toBe("R$ 1,235");
  });
  it("ausente aparece como — e zero real como zero", () => {
    expect(brlValor(null)).toBe("—");
    expect(formatMoney(undefined)).toBe("—");
    expect(formatPercent(null)).toBe("—");
    expect(formatNumber(Number.NaN)).toBe("—");
    expect(n(brlValor(0))).toBe("R$ 0,00");
  });
});
