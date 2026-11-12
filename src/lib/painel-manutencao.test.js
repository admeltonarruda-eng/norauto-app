import { describe, expect, it } from "vitest";
import { indicadoresPorVeiculo, mesesEntre, osPorMes, totaisPainel } from "./painel-manutencao";

const V = [{ id: "v1", placa: "ABC1D23", modelo: "Van", contract_id: "c1" }, { id: "v2", placa: "XYZ9K88", modelo: "Ônibus", contract_id: "c1" }];
const L = (o) => ({ veiculo_id: "v1", placa: "ABC1D23", litros: 50, valor_total: 300, km: null, combustivel: "DIESEL", posto_id: null, posto: null, ...o });
const OS = (o) => ({ id: Math.random().toString(), veiculo_id: "v1", tipo: "preventiva", status: "aberta", aberta_em: "2026-10-05T10:00:00Z", contract_id: "c1", ...o });

describe("painel de manutenção", () => {
  it("lista os meses do período, virando o ano", () => {
    expect(mesesEntre("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
  it("O.S. por mês separa preventiva e corretiva e não conta canceladas", () => {
    const r = osPorMes([OS({}), OS({ tipo: "corretiva", status: "concluida" }), OS({ status: "cancelada" }), OS({ aberta_em: "2026-11-02T00:00:00Z" })], ["2026-10", "2026-11"]);
    expect(r).toEqual([
      { mes: "2026-10", total: 2, preventiva: 1, corretiva: 1, concluidas: 1 },
      { mes: "2026-11", total: 1, preventiva: 1, corretiva: 0, concluidas: 0 },
    ]);
  });
  it("custo por km soma combustível, pneus e alinhamento sobre os km rodados; litros por km = litros ÷ km", () => {
    const lancs = [L({ data: "2026-09-28", km: 10000 }), L({ data: "2026-10-10", km: 10500 }), L({ data: "2026-10-20", km: 11000 })];
    const extras = [{ veiculo_id: "v1", data: "2026-10-15", custo: 400, origem: "pneus" }, { veiculo_id: "v1", data: "2026-10-16", custo: "200", origem: "alinhamento" }];
    const [l] = indicadoresPorVeiculo(["2026-10"], lancs, extras, [OS({})], V);
    expect(l).toMatchObject({ placa: "ABC1D23", os: 1, combustivel: 600, pneus: 400, alinhamento: 200, custo: 1200, litros: 100, kmRodado: 1000 });
    expect(l.custoKm).toBeCloseTo(1.2, 5);
    expect(l.litrosKm).toBeCloseTo(0.1, 5);
  });
  it("hodômetro impossível não entra no custo por km, mas o custo do veículo continua contando", () => {
    const lancs = [L({ data: "2026-09-28", km: 10000 }), L({ data: "2026-10-10", km: 90000 })];
    const [l] = indicadoresPorVeiculo(["2026-10"], lancs, [], [], V);
    expect(l.custo).toBe(300);
    expect(l.kmRodado).toBeNull();
    expect(l.kmAConferir).toBe(true);
  });
  it("totais: custo médio por km ponderado pelos km e custo por veículo = custo ÷ veículos com custo", () => {
    const lancs = [
      L({ data: "2026-09-30", km: 1000 }), L({ data: "2026-10-10", km: 2000, valor_total: 500 }),
      L({ veiculo_id: "v2", placa: "XYZ9K88", data: "2026-09-30", km: 5000 }), L({ veiculo_id: "v2", placa: "XYZ9K88", data: "2026-10-10", km: 6000, valor_total: 1500, litros: 100 }),
    ];
    const t = totaisPainel(indicadoresPorVeiculo(["2026-10"], lancs, [], [], V));
    expect(t.veiculos).toBe(2);
    expect(t.custo).toBe(2000);
    expect(t.km).toBe(2000);
    expect(t.custoMedioKm).toBeCloseTo(1, 5);
    expect(t.litrosKm).toBeCloseTo(0.075, 5);
    expect(t.custoPorVeiculo).toBe(1000);
  });
});
