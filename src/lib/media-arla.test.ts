import { describe, expect, it } from "vitest";
import { ehArla, kmPorLitroArla } from "./media-arla";

describe("média do Arla (km/L), separada do combustível", () => {
  it("1.200 km com 2 L de Arla = 600 km/L", () => expect(kmPorLitroArla(1200, 2)).toBe(600));
  it("sem Arla ou sem km rodado fica sem média", () => { expect(kmPorLitroArla(1200, 0)).toBeNull(); expect(kmPorLitroArla(null, 20)).toBeNull(); });
  it("reconhece Arla e não confunde com diesel", () => { expect(ehArla("ARLA 32 ESTRADA - 20")).toBe(true); expect(ehArla("OLEO DIESEL B S10")).toBe(false); });
});
