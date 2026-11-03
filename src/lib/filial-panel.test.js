import { describe, expect, test } from "bun:test";
import { aderencia, mesesVigentesNoAno, parseCompetencia, planoDoContrato, somarPorFilial, totalGeral } from "./filial-panel";

describe("painel por filial", () => {
  test("lê a competência MMM/AAAA", () => {
    expect(parseCompetencia("ABR/2026")).toEqual({ ano: 2026, mes: 4 });
    expect(parseCompetencia("DEZ/2025")).toEqual({ ano: 2025, mes: 12 });
    expect(parseCompetencia("2026-04")).toBeNull();
  });

  test("meses vigentes respeitam início e fim do contrato dentro do ano", () => {
    expect(mesesVigentesNoAno("2026-03-15", "2026-08-10", 2026)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(mesesVigentesNoAno("2024-01-01", null, 2026)).toHaveLength(12);
    expect(mesesVigentesNoAno("2027-01-01", null, 2026)).toEqual([]);
  });

  test("plano usa o orçamento do ano quando existe", () => {
    const orc = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10].map((v) => v * 1000);
    const p = planoDoContrato({ inicio: "2025-01-01", fim: null, mensalRef: 99999, orcamentoMensal: orc, ano: 2026, ateMes: 11 });
    expect(p).toEqual({ planoAno: 120000, planoAteMes: 110000, origem: "orcamento" });
  });

  test("sem orçamento, plano = mensal de referência × meses vigentes", () => {
    const p = planoDoContrato({ inicio: "2026-06-01", fim: "2027-05-31", mensalRef: 20000, ano: 2026, ateMes: 11 });
    expect(p).toEqual({ planoAno: 140000, planoAteMes: 120000, origem: "mensal" });
  });

  test("sem valor mensal nem orçamento fica sem plano", () => {
    expect(planoDoContrato({ inicio: "2025-01-01", fim: null, mensalRef: 0, ano: 2026, ateMes: 11 }).origem).toBe("sem_plano");
  });

  test("faixas de aderência: 95% no plano, 80% atenção, abaixo disso abaixo", () => {
    expect(aderencia(95, 100).faixa).toBe("no_plano");
    expect(aderencia(80, 100).faixa).toBe("atencao");
    expect(aderencia(79, 100).faixa).toBe("abaixo");
    expect(aderencia(50, 0)).toEqual({ pct: null, faixa: "sem_plano" });
  });

  test("totais por filial somam só na unidade e o total geral bate com a soma das unidades", () => {
    const m = somarPorFilial([
      { filialId: "belem", t: { planoAteMes: 1000.005, medido: 500, contratos: 1 } },
      { filialId: "belem", t: { planoAteMes: 2000, medido: 1500, contratos: 1 } },
      { filialId: "juruti", t: { planoAteMes: 300, faturado: 300, contratos: 1 } },
    ]);
    expect(m.get("belem").planoAteMes).toBe(3000.01);
    expect(m.get("belem").contratos).toBe(2);
    expect(m.get("juruti").faturado).toBe(300);
    const g = totalGeral(m.values());
    expect(g.contratos).toBe(3);
    expect(g.medido).toBe(2000);
  });
});
