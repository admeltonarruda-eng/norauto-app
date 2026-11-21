import { describe, it, expect } from "vitest";
import { ratearPeriodo, lucroPorVeiculo, serieMensal, mesesDoAno } from "./lucro-veiculo";
describe("lucro por veículo", () => {
  it("período de mês cheio fica no mês", () => expect([...ratearPeriodo("2026-09-01", "2026-09-30", 11314.98)]).toEqual([["2026-09", 11314.98]]));
  it("período quebrado é rateado pelos dias e soma o total", () => {
    const r = ratearPeriodo("2026-09-16", "2026-10-15", 3000);
    expect(r.get("2026-09")).toBe(1500); expect(r.get("2026-10")).toBe(1500);
  });
  const meses = ["2026-09", "2026-10"];
  const v = [{ id: "v1", placa: "SNA8J29", depreciacao: 1000, inicio_uso: "2025-01-01" }];
  const per = [
    { veiculo_id: null, placa: "SNA8J29", periodo_inicio: "2026-09-01", periodo_fim: "2026-09-30", valor: 11314.98, tipo: "locacao", estornado_em: null },
    { veiculo_id: "v1", placa: "SNA8J29", periodo_inicio: "2026-09-01", periodo_fim: "2026-09-30", valor: 1598, tipo: "reembolso", estornado_em: null },
    { veiculo_id: "v1", placa: "SNA8J29", periodo_inicio: "2026-10-01", periodo_fim: "2026-10-31", valor: 9999, tipo: "locacao", estornado_em: "2026-11-01" },
  ];
  const custos = [{ veiculo_id: "v1", data: "2026-09-10", valor: 800, origem: "combustivel" as const }, { veiculo_id: "v1", data: "2026-09-12", valor: 1598, origem: "os" as const }];
  const [l] = lucroPorVeiculo(v, per, custos, meses);
  it("lucro = locação + reembolso − (combustível + O.S. + depreciação)", () => expect(l!.meses[0]).toMatchObject({ receita: 12912.98, custo: 3398, lucro: 9514.98 }));
  it("estornado não conta; mês sem receita mostra só o custo", () => expect(l!.meses[1]).toMatchObject({ locacao: null, receita: null, custo: 1000, lucro: -1000 }));
  it("acumulado do ano", () => expect(serieMensal([l!], meses).map((s) => s.lucroAcumulado)).toEqual([9514.98, 8514.98]));
  it("12 meses no ano", () => expect(mesesDoAno(2026)).toHaveLength(12));
});
