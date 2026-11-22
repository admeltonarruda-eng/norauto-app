import { describe, expect, it } from "vitest";
import { linhaDoTempoPlaca, rankingPorModelo } from "./ranking-modelos";

const l = (placa: string, data: string, km: number, litros: number) => ({ placa, veiculo_id: placa, data, km, litros, valor_total: litros * 6, combustivel: "DIESEL" });

describe("ranking por modelo", () => {
  it("ordena da melhor para a pior média km/l", () => {
    const r = rankingPorModelo([l("A", "2026-01-01", 0, 50), l("A", "2026-01-10", 500, 50), l("B", "2026-01-01", 0, 50), l("B", "2026-02-10", 1000, 50)],
      (id) => (id === "A" ? "Hilux" : "Sprinter"));
    expect(r.map((x) => x.modelo)).toEqual(["Sprinter", "Hilux"]);
    expect(r[0]!.kml).toBe(20);
    expect(r[0]!.litrosMes).toBe(50);
  });
  it("km/l de cada abastecimento usa o km desde o anterior", () => {
    const t = linhaDoTempoPlaca([l("A", "2026-01-10", 400, 40), l("A", "2026-01-01", 0, 50)]);
    expect(t[0]!.kml).toBeNull();
    expect(t[1]!.kml).toBe(10);
  });
});

import { compararPeriodos as cp } from "./ranking-modelos";
describe("compararPeriodos", () => {
  it("usa o abastecimento anterior ao período e calcula a variação", () => {
    const l = (data: string, km: number, litros: number) => ({ placa: "ABC1234", veiculo_id: "v", data, km, litros, valor_total: 1, combustivel: "DIESEL" });
    const r = cp([l("2026-09-30", 1000, 10), l("2026-10-10", 1100, 10), l("2026-11-10", 1180, 10)], { ini: "2026-10-01", fim: "2026-10-31" }, { ini: "2026-11-01", fim: "2026-11-30" }, () => "Hilux");
    expect(r.modelos[0]!.kmlA).toBe(10);
    expect(r.modelos[0]!.kmlB).toBe(8);
    expect(r.modelos[0]!.pct).toBe(-20);
  });
});

import { alertasConsumoModelo } from "./ranking-modelos";
describe("alertasConsumoModelo", () => {
  it("alerta veículo mais de 20% abaixo da média do modelo", () => {
    const l = (placa: string, data: string, km: number, litros: number) => ({ placa, veiculo_id: placa, data, km, litros, valor_total: 1, combustivel: "DIESEL" });
    const base = ["AAA1111", "BBB2222", "CCC3333"].flatMap((p) => [l(p, "2026-10-01", 1000, 10), l(p, "2026-10-10", 1100, 10)]);
    const ruim = [l("DDD4444", "2026-10-01", 1000, 10), l("DDD4444", "2026-10-10", 1050, 10)];
    const r = alertasConsumoModelo([...base, ...ruim], () => "Hilux");
    expect(r.map((x) => x.placa)).toEqual(["DDD4444"]);
    expect(r[0]!.tipo).toBe("abaixo");
  });
});

import { rankingPorMotorista } from "./ranking-modelos";
describe("rankingPorMotorista", () => {
  it("atribui o km/l a quem abasteceu e compara com a média do modelo", () => {
    const l = (data: string, km: number, litros: number, motorista: string) => ({ placa: "ABC1234", veiculo_id: "v", data, km, litros, valor_total: 1, combustivel: "DIESEL", motorista });
    const r = rankingPorMotorista([l("2026-10-01", 1000, 10, "Ana"), l("2026-10-02", 1120, 10, "Ana"), l("2026-10-03", 1200, 10, "Beto")], () => "Hilux");
    expect(r[0]!.motorista).toBe("Ana");
    expect(r[0]!.kml).toBe(12);
    expect(r.find((x) => x.motorista === "Beto")!.indice).toBe(80);
  });
});

import { evolucaoMensalMotorista } from "./ranking-modelos";
describe("evolucaoMensalMotorista e período", () => {
  const l = (data: string, km: number, litros: number, motorista: string) => ({ placa: "ABC1234", veiculo_id: "v", data, km, litros, valor_total: 1, combustivel: "DIESEL", motorista });
  const base = [l("2026-09-30", 900, 10, "Beto"), l("2026-10-01", 1000, 10, "Ana"), l("2026-10-02", 1120, 10, "Ana"), l("2026-11-03", 1200, 10, "Ana")];
  it("filtra pelo período sem perder o km anterior", () => {
    const r = rankingPorMotorista(base, () => "Hilux", { ini: "2026-10-01", fim: "2026-10-31" });
    expect(r.map((x) => x.motorista)).toEqual(["Ana"]);
    expect(r[0]!.abastecimentos).toBe(2);
  });
  it("mostra índice por mês e a variação", () => {
    const ana = rankingPorMotorista(base, () => "Hilux").find((x) => x.motorista === "Ana")!;
    const ev = evolucaoMensalMotorista(ana);
    expect(ev.map((e) => e.mes)).toEqual(["2026-10", "2026-11"]);
    expect(ev[1]!.variacao).toBeLessThan(0);
  });
});

import { mediasPorContrato } from "./ranking-modelos";
describe("mediasPorContrato", () => {
  it("separa por contrato e ordena da melhor para a pior média", () => {
    const l = (placa: string, data: string, km: number) => ({ placa, veiculo_id: placa, data, km, litros: 10, valor_total: 60, combustivel: "DIESEL", motorista: placa === "AAA1111" ? "Ana" : "Beto" });
    const lista = [l("AAA1111", "2026-10-01", 1000), l("AAA1111", "2026-10-05", 1120), l("BBB2222", "2026-10-01", 1000), l("BBB2222", "2026-10-05", 1080)];
    const r = mediasPorContrato(lista, () => "Hilux", (v) => (v === "AAA1111" ? "C1" : "C2"));
    expect(r.map((g) => g.contractId)).toEqual(["C1", "C2"]);
    expect(r[0]!.indice).toBe(120);
    expect(r[1]!.motoristas[0]!.motorista).toBe("Beto");
  });
});

import { evolucaoPorContrato } from "./ranking-modelos";
describe("evolucaoPorContrato", () => {
  it("agrupa por mês e por ano, por contrato e na frota", () => {
    const l = (data: string, km: number) => ({ placa: "AAA1111", veiculo_id: "v", data, km, litros: 10, valor_total: 60, combustivel: "DIESEL" });
    const lista = [l("2025-12-01", 1000), l("2025-12-20", 1100), l("2026-01-10", 1180)];
    const mes = evolucaoPorContrato(lista, () => "Hilux", () => "C1", "mes");
    expect(mes.get("C1")!.map((p) => p.periodo)).toEqual(["2025-12", "2026-01"]);
    expect(mes.get("C1")![1]!.kml).toBe(8);
    const ano = evolucaoPorContrato(lista, () => "Hilux", () => "C1", "ano");
    expect(ano.get("*")!.map((p) => p.periodo)).toEqual(["2025", "2026"]);
  });
});

import { variacaoContratos } from "./ranking-modelos";
describe("variacaoContratos", () => {
  it("compara primeiro e último mês, maior alta primeiro, ignora a frota", () => {
    const p = (periodo: string, kml: number, indice: number) => ({ periodo, litros: 1, valor: 1, km: 1, kml, indice });
    const r = variacaoContratos(new Map([["*", [p("2026-01", 8, 100), p("2026-03", 9, 110)]], ["A", [p("2026-01", 10, 100), p("2026-03", 8, 80)]], ["B", [p("2026-01", 8, 90), p("2026-02", 9, 99)]]]));
    expect(r.map((x) => x.contractId)).toEqual(["B", "A"]);
    expect(r[1]!.dIndice).toBe(-20); expect(r[1]!.dKmlPct).toBe(-20);
  });
});

describe("variacaoContratos mês anterior", () => {
  it("compara o último mês com o anterior", () => {
    const p = (periodo: string, kml: number, indice: number) => ({ periodo, litros: 1, valor: 1, km: 1, kml, indice });
    const r = variacaoContratos(new Map([["A", [p("2026-01", 10, 100), p("2026-02", 9, 90), p("2026-03", 9.9, 99)]]]), "mesAnterior");
    expect(r[0]!.de).toBe("2026-02"); expect(r[0]!.dIndice).toBe(9);
  });
});

import { alertasVariacaoContratos } from "./ranking-modelos";
describe("alertasVariacaoContratos", () => {
  it("alerta só acima do limite, quedas primeiro", () => {
    const v = (contractId: string, dIndice: number, dKmlPct: number) => ({ contractId, de: "a", ate: "b", indiceDe: 0, indiceAte: 0, dIndice, kmlDe: 0, kmlAte: 0, dKmlPct });
    const r = alertasVariacaoContratos([v("A", 12, 3), v("B", -5, -15), v("C", 10, 10)], { indicePontos: 10, kmlPct: 10 });
    expect(r.map((x) => x.contractId)).toEqual(["B", "A"]);
    expect(r[0]!.motivos).toEqual(["km/l -15,0%"]);
  });
});
