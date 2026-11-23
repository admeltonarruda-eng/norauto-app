import { describe, expect, it } from "vitest";
import { baldeEmLitros, baldesEquivalentes } from "./aprovacao-posto";

describe("Arla em balde de 20 L", () => {
  it("1 balde de R$ 99,00 vira 20 L a R$ 4,950/L e o total continua R$ 99,00", () => {
    expect(baldesEquivalentes("ARLA 32 ESTRADA - 20", 1, 20, 99, 99)).toBe(1);
    expect(baldeEmLitros(1, 99)).toEqual({ litros: 20, valor: 99, precoLitro: 4.95 });
  });
  it("2 baldes viram 40 L", () => {
    expect(baldesEquivalentes("ARLA 32", 2, 40, 198, 198)).toBe(2);
    expect(baldeEmLitros(2, 198).litros).toBe(40);
  });
  it("valor diferente ou diesel não é balde", () => {
    expect(baldesEquivalentes("ARLA 32", 1, 20, 99, 120)).toBeNull();
    expect(baldesEquivalentes("OLEO DIESEL B S10", 1, 20, 99, 99)).toBeNull();
  });
});
