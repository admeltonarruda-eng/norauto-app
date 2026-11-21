import { describe, expect, it } from "vitest";
import { atingimentoPonderado, classificarDesempenho, nivelRiscoNr1, percentualMeta, quadrante9Box, turnover } from "./rh-academy";

describe("rh-academy", () => {
  it("9BOX: alto desempenho e alto potencial = Talento", () => {
    expect(quadrante9Box(4.5, 5)?.nome).toBe("Talento");
    expect(quadrante9Box(1, 1)?.nome).toBe("Insuficiente");
    expect(quadrante9Box(null, 3)).toBeNull();
  });
  it("turnover = desligados ÷ headcount", () => {
    expect(turnover(3, 60)).toBe(5);
    expect(turnover(3, 0)).toBeNull();
  });
  it("% meta, inclusive menor é melhor", () => {
    expect(percentualMeta(80, 100)).toBe(80);
    expect(percentualMeta(5, 10, true)).toBe(200);
    expect(percentualMeta(10, 0)).toBeNull();
    expect(atingimentoPonderado([{ pct: 100, peso: 3 }, { pct: 50, peso: 1 }])).toBe(87.5);
  });
  it("nível NR-1 = probabilidade × severidade", () => {
    expect(nivelRiscoNr1(4, 5)).toBe("Crítico");
    expect(nivelRiscoNr1(4, 3)).toBe("Alto");
    expect(nivelRiscoNr1(3, 2)).toBe("Moderado");
    expect(nivelRiscoNr1(1, 5)).toBe("Baixo");
    expect(nivelRiscoNr1(null, 3)).toBeNull();
  });
  it("classificação do desempenho", () => {
    expect(classificarDesempenho(4.5)).toBe("Destaque");
    expect(classificarDesempenho(4)).toBe("Acima");
    expect(classificarDesempenho(3)).toBe("Dentro");
    expect(classificarDesempenho(2.9)).toBe("Abaixo");
    expect(classificarDesempenho(null)).toBeNull();
  });
});
