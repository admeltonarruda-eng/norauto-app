import { describe, it, expect } from "vitest";
import { compararCupom, type CupomPosto } from "./alerta-abastecimento";
const cupom: CupomPosto = { data: "2026-11-19", hora: null, placa: "TVS4I80", litros: 146.675, preco_litro: 7.19, valor_total: 1179.59, km: 57326, combustivel: "DIESEL B S10", posto: null, cnpj_posto: null, numero_cupom: null,
  itens: [{ produto: "DIESEL B S10 ADT", litros: 146.675, valor: 1054.59 }, { produto: "ARLA OX BB 20 LT", litros: 20, valor: 125 }] };
const base = { data: "2026-11-19", placa: "TVS4I80", km: 57326, posto: null };
const div = (c: ReturnType<typeof compararCupom>) => c.filter((x) => x.status === "divergente").map((x) => x.campo);
describe("cupom com diesel + Arla", () => {
  it("Arla confere com a linha da Arla", () => { expect(div(compararCupom(cupom, { ...base, litros: 20, valor_total: 125, combustivel: "ARLA" }))).toEqual([]); });
  it("diesel com valor da Arla somado continua divergente", () => { expect(div(compararCupom(cupom, { ...base, litros: 146.68, valor_total: 1179.59, combustivel: "DIESEL" }))).toContain("Valor total (R$)"); });
});
