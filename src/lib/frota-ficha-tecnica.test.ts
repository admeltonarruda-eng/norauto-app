import { describe, expect, it } from "vitest";
import { classificarConsumo, consumoReal } from "./frota-ficha-tecnica";

describe("classificarConsumo", () => {
  it("95% do Inmetro é excelente", () => expect(classificarConsumo(9.5, 10).classe).toBe("excelente"));
  it("80% do Inmetro é regular", () => expect(classificarConsumo(8, 10).classe).toBe("regular"));
  it("abaixo de 80% é ruim", () => expect(classificarConsumo(7.9, 10).classe).toBe("ruim"));
  it("sem Inmetro fica sem base", () => expect(classificarConsumo(9, null).classe).toBe("sem_base"));
});

describe("consumoReal", () => {
  it("km rodado ÷ litros após o primeiro, ignorando km suspeito", () => {
    const r = consumoReal([
      { km: 1000, litros: 40 },
      { km: 1500, litros: 50 },
      { km: 99999, litros: 10, km_suspeito: true },
      { km: 2000, litros: 50 },
    ]);
    expect(r.kmL).toBe(10);
    expect(r.amostras).toBe(2);
  });
  it("uma leitura só não dá base", () => expect(consumoReal([{ km: 10, litros: 5 }]).kmL).toBeNull());
});

import { modeloChave } from "./frota-ficha-tecnica";
describe("modeloChave", () => {
  it("liga variações de espaço e acento ao mesmo modelo", () =>
    expect(modeloChave("toyota hilux  2.8 diesel aut. ")).toBe(modeloChave("TOYOTA HILUX 2.8 DIESEL AUT.")));
});

import { parametrosEfetivos } from "./frota-ficha-tecnica";
describe("parametrosEfetivos", () => {
  const ficha = { tanque_l: 80, consumo_cidade_km_l: 9, consumo_estrada_km_l: 11, combustivel: "Diesel", situacao: "aprovado" };
  it("placa sem valor herda tanque e consumo (média cidade/estrada) do modelo aprovado", () => {
    const r = parametrosEfetivos(null, ficha);
    expect(r.capacidade_tanque_l).toBe(80); expect(r.consumo_homologado_km_l).toBe(10); expect(r.origem_tanque).toBe("modelo");
  });
  it("valor da placa vence o do modelo", () =>
    expect(parametrosEfetivos({ capacidade_tanque_l: 70, consumo_homologado_km_l: null }, ficha).capacidade_tanque_l).toBe(70));
  it("ficha só sugerida não vale", () =>
    expect(parametrosEfetivos(null, { ...ficha, situacao: "sugerido" }).capacidade_tanque_l).toBeNull());
});
