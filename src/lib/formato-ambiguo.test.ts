import { describe, expect, it } from "vitest";
import { formatoAmbiguo } from "./formato-ambiguo";
describe("formatoAmbiguo", () => {
  it("lançamento normal passa", () => expect(formatoAmbiguo({ litros: 150, valor_total: 1090, combustivel: "DIESEL" })).toBeNull());
  it("ponto de milhar no valor (1.090 → 1,09)", () => expect(formatoAmbiguo({ litros: 151.1, valor_total: 1.09, combustivel: null })!.sugestao).toEqual({ litros: 151.1, valor_total: 1090 }));
  it("ponto de milhar nos litros", () => expect(formatoAmbiguo({ litros: 39842, valor_total: 278.5, combustivel: null })!.sugestao).toEqual({ litros: 39.842, valor_total: 278.5 }));
  it("vírgula dos centavos perdida", () => expect(formatoAmbiguo({ litros: 190.25, valor_total: 136789, combustivel: null })!.sugestao).toEqual({ litros: 190.25, valor_total: 1367.89 }));
  it("sem correção única só sinaliza", () => { const r = formatoAmbiguo({ litros: 225, valor_total: 0.01, combustivel: null })!; expect(r.sugestao).toBeNull(); });
  it("Arla não entra na regra", () => expect(formatoAmbiguo({ litros: 20, valor_total: 300, combustivel: "ARLA" })).toBeNull());
});
