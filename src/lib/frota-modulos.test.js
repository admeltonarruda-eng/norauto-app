import { describe, expect, test } from "bun:test";
import { alertasFrotaPrevista, depreciacaoMensal, receitaPorVeiculo, economiaVeiculo } from "./frota-economia";
import { situacaoPneu, cpk, kmRestante } from "./pneus";
import { conciliarTurno, mediasPorVeiculo, compararMedicao } from "./abastecimento";

const v = (o) => ({ id: "v", contract_id: "c", ativo: true, valor_compra: null, valor_fipe: null, data_compra: null, ...o });

describe("custo × receita", () => {
  test("depreciação real = (compra − FIPE) / meses de uso", () => {
    const d = depreciacaoMensal(v({ valor_compra: 120000, valor_fipe: 96000, data_compra: "2025-11-07" }), "2026-11-07");
    expect(d.valor).toBe(2000);
    expect(d.estimada).toBe(false);
  });
  test("sem FIPE: compra / 60 meses, estimada", () => {
    expect(depreciacaoMensal(v({ valor_compra: 60000 }), "2026-11-07")).toEqual({ valor: 1000, estimada: true });
  });
  test("receita do contrato dividida pelos veículos vinculados", () => {
    const r = receitaPorVeiculo([v({ id: "a" }), v({ id: "b" }), v({ id: "x", ativo: false })], new Map([["c", 10000]]));
    expect(r.get("a")).toBe(5000);
    expect(r.has("x")).toBe(false);
  });
  test("margem = receita − depreciação − combustível", () => {
    expect(economiaVeiculo(v({ valor_compra: 60000 }), "2026-11-07", 5000, 1500).margem).toBe(2500);
  });
  test("contrato com 3 previstos e 1 alocado falta 2", () => {
    expect(alertasFrotaPrevista([{ contract_id: "c", quantidade: 3 }], [v({})])[0]).toMatchObject({ falta: 2, excesso: 0 });
  });
  test("frota igual ao previsto não gera alerta", () => {
    expect(alertasFrotaPrevista([{ contract_id: "c", quantidade: 1 }], [v({})])).toHaveLength(0);
  });
});

describe("pneus", () => {
  test("sulco 1,6 mm é crítico (limite legal)", () => expect(situacaoPneu({ sulco_atual: 1.6, status: "montado" })).toBe("critico"));
  test("sulco 3,0 mm indica recapagem", () => expect(situacaoPneu({ sulco_atual: 3, status: "montado" })).toBe("recapar"));
  test("CPK = custo / km rodado incluindo o trecho montado", () => {
    const p = { sulco_inicial: 16, sulco_atual: 10, km_acumulado: 10000, custo_total: 2000, status: "montado", vida: 0, km_montagem: 50000 };
    expect(cpk(p, 60000)).toBe(0.1);
  });
  test("km restante projetado pelo desgaste", () => {
    const p = { sulco_inicial: 16, sulco_atual: 10, km_acumulado: 30000, custo_total: 0, status: "estoque", vida: 0, km_montagem: null };
    expect(kmRestante(p)).toBe(35000);
  });
});

describe("abastecimento", () => {
  test("turno confere: abertura 10.000 + entrada 5.000 − saídas 3.000 = 12.000", () => {
    const c = conciliarTurno({ estoque_abertura: 10000, entradas_litros: 5000, estoque_fechamento: 12000, encerrante_abertura: 100, encerrante_fechamento: 3100 }, 3000);
    expect(c.teorico).toBe(12000);
    expect(c.ok).toBe(true);
  });
  test("falta de 100 L em 3.000 movimentados está fora da tolerância", () => {
    const c = conciliarTurno({ estoque_abertura: 10000, entradas_litros: 0, estoque_fechamento: 6900, encerrante_abertura: null, encerrante_fechamento: null }, 3000);
    expect(c.diferenca).toBe(-100);
    expect(c.ok).toBe(false);
  });
  test("média km/l desconsidera o primeiro abastecimento", () => {
    const m = mediasPorVeiculo([
      { veiculo_id: "a", placa: "A", data: "2026-11-01", litros: 50, valor_total: 300, km: 1000 },
      { veiculo_id: "a", placa: "A", data: "2026-11-05", litros: 40, valor_total: 240, km: 1400 },
    ])[0];
    expect(m.kml).toBe(10);
  });
  test("medição do fornecedor 2% acima é divergente", () => {
    expect(compararMedicao({ litros: 1000, valor: 6000 }, { litros: 1000, valor: 6120 }).status).toBe("divergente");
    expect(compararMedicao({ litros: 1000, valor: 6000 }, { litros: 1000, valor: 6030 }).status).toBe("confere");
  });
});
