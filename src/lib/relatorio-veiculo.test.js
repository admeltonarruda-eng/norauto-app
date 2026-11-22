import { describe, expect, it } from "vitest";
import { relatorioMensalVeiculos, totaisRelatorioVeiculos } from "./relatorio-veiculo";

const L = (o) => ({ veiculo_id: "v1", placa: "ABC1D23", litros: 50, valor_total: 300, km: null, combustivel: "DIESEL", posto_id: "p1", posto: "AUTO POSTO CABANOS", ...o });
const FAT = { id: "f1", posto_id: "p1", nomes: ["AUTO POSTO CABANOS LTDA"], periodo_inicio: "2026-10-15", periodo_fim: "2026-10-31" };
const I = (o) => ({ fatura_id: "f1", placa: "ABC-1D23", veiculo_id: null, litros: 50, valor: 300, categoria: "DIESEL", produto: "DIESEL S10", ...o });

describe("relatório mensal por veículo", () => {
  it("km rodados = último km do mês − último km do mês anterior; km/l e custo por km sobre todo o mês", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-09-28", km: 10000 }), L({ data: "2026-10-10", km: 10500 }), L({ data: "2026-10-20", km: 11000 })], [], []);
    expect(l).toMatchObject({ kmInicial: 10000, kmFinal: 11000, kmRodado: 1000, litros: 100, valor: 600 });
    expect(l.kml).toBe(10);
    expect(l.custoKm).toBeCloseTo(0.6, 5);
  });
  it("sem km anterior ao mês, o 1º abastecimento do mês é a base e seus litros não entram no km/l", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-10-02", km: 20000 }), L({ data: "2026-10-12", km: 20400, litros: 40 })], [], []);
    expect(l.kmRodado).toBe(400);
    expect(l.kml).toBe(10);
  });
  it("ARLA fica fora do custo, dos litros e do km/l", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-09-30", km: 1000 }), L({ data: "2026-10-05", km: 1500 }), L({ data: "2026-10-05", litros: 10, valor_total: 50, combustivel: "ARLA" })], [], []);
    expect(l.litros).toBe(50);
    expect(l.valor).toBe(300);
    expect(l.abastecimentos).toBe(1);
    expect(l.kml).toBe(10);
  });
  it("compara com o fechamento do posto: placa com '-' na fatura cai no mesmo veículo e confere", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-10-20", km: 5000 })], [FAT], [I({ data: "2026-10-20" })]);
    expect(l.situacao).toBe("confere");
    expect(l.posto).toEqual({ litros: 50, valor: 300 });
  });
  it("diferença maior que R$ 1 entre sistema e fatura = divergente", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-10-20" })], [FAT], [I({ data: "2026-10-20", valor: 310 })]);
    expect(l.situacao).toBe("divergente");
    expect(l.difValor).toBe(-10);
  });
  it("lançamento de outro posto ou fora do período da nota não entra na comparação", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-10-05" }), L({ data: "2026-10-20", posto_id: "p2", posto: "POSTO ALIANCA" })], [FAT], []);
    expect(l.situacao).toBe("sem_fatura");
    expect(l.sistemaNoPosto.valor).toBe(0);
  });
  it("faturado pelo posto sem lançamento no sistema aparece como 'faturado e não lançado'", () => {
    const r = relatorioMensalVeiculos("2026-10", [], [FAT], [I({ data: "2026-10-18" })]);
    expect(r[0].situacao).toBe("so_posto");
    expect(totaisRelatorioVeiculos(r).divergentes).toBe(1);
  });
  it("hodômetro digitado errado (281.042 num carro com 24.389) é descartado e não infla os km", () => {
    const [l] = relatorioMensalVeiculos("2026-10", [L({ data: "2026-09-30", km: 24000 }), L({ data: "2026-10-05", km: 24389 }), L({ data: "2026-10-10", km: 281042 }), L({ data: "2026-10-15", km: 24900 })], [], []);
    expect(l.kmRodado).toBe(900);
    expect(l.kmDescartados).toBe(1);
    expect(l.kmAConferir).toBe(true);
  });
  it("placa errada na fatura (TVQ8B54) usa a correção aprendida e cai no veículo certo", () => {
    const r = relatorioMensalVeiculos("2026-10", [L({ placa: "TVQ8B59", data: "2026-10-31" })], [FAT], [I({ placa: "TVQ8B54", data: "2026-10-31" })], { correcoes: new Map([["TVQ8B54", "TVQ8B59"]]) });
    expect(r).toHaveLength(1);
    expect(r[0].situacao).toBe("confere");
  });
});

import { evolucaoCustoMensal } from "./relatorio-veiculo";
describe("evolucaoCustoMensal", () => {
  it("mostra custo de combustível e R$/km mês a mês, sem Arla", () => {
    const a = (data, km, valor_total, combustivel = "DIESEL") => ({ placa: "ABC1234", veiculo_id: "v", data, km, litros: 50, valor_total, combustivel, posto_id: null, posto: null });
    const ev = evolucaoCustoMensal("2026-10", 2, [a("2026-08-30", 1000, 300), a("2026-09-20", 1500, 300), a("2026-10-20", 2000, 450), a("2026-10-21", null, 80, "ARLA")]);
    expect(ev.map((e) => e.mes)).toEqual(["2026-09", "2026-10"]);
    expect(ev[1].custo).toBe(450);
    expect(ev[1].custoKm).toBe(0.9);
    expect(ev[1].varCusto).toBe(50);
  });
});
