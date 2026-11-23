import { describe, it, expect } from "vitest";
import { alertasIncompativeis, categoriaMotivo } from "./combustivel-incompativel";
const med = new Map([["f|DIESEL", 6.0], ["f|GASOLINA", 7.0], ["f|ETANOL", 4.5]]);
const L = (id: string, comb: string, litros: number, valor: number) => ({ id, veiculo_id: "v", filial_id: "f", litros, valor_total: valor, combustivel: comb });
describe("combustível incompatível", () => {
  it("gasolina lançada em veículo diesel com preço de diesel = alta", () => {
    const a = alertasIncompativeis([L("a", "GASOLINA", 40, 240)], new Map([["v", "Diesel S10"]]), new Map(), med);
    expect(a[0]?.gravidade).toBe("alta");
  });
  it("diesel em veículo diesel no preço normal não alerta", () => {
    expect(alertasIncompativeis([L("b", "DIESEL S10", 40, 240)], new Map([["v", "Diesel S10"]]), new Map(), med)).toHaveLength(0);
  });
  it("sem cadastro, só histórico diferente = média", () => {
    const a = alertasIncompativeis([L("c", "ETANOL", 40, 180)], new Map(), new Map([["v", ["DIESEL", "DIESEL", "DIESEL", "DIESEL"]]]), med);
    expect(a[0]?.gravidade).toBe("media");
  });
  it("motivo do tanque vira categoria tanque", () => expect(categoriaMotivo("x; 90 L acima do tanque de 80 L — conferir")).toBe("tanque"));
});
describe("flex sem cadastro", () => {
  it("etanol em placa que costuma usar gasolina não alerta", () => {
    expect(alertasIncompativeis([L("d", "ETANOL", 40, 180)], new Map(), new Map([["v", ["GASOLINA", "GASOLINA", "GASOLINA", "GASOLINA"]]]), med)).toHaveLength(0);
  });
});
