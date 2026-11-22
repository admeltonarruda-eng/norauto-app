import { describe, it, expect } from "vitest";
import { ordenarFila, slaRestanteHoras, calibrar, desvioPct } from "./fila";
const T = Date.parse("2026-11-22T12:00:00Z");
describe("fila", () => {
  it("maior score primeiro, depois SLA mais próximo", () => {
    const l = [{ id: "a", score: 60, avaliado_em: "2026-11-22T10:00:00Z", prazo_sla_horas: 24 }, { id: "b", score: 90, avaliado_em: "2026-11-22T10:00:00Z", prazo_sla_horas: 4 }, { id: "c", score: 60, avaliado_em: "2026-11-21T14:00:00Z", prazo_sla_horas: 24 }];
    expect(ordenarFila(l, T).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("SLA vencido é negativo", () => { expect(slaRestanteHoras("2026-11-21T10:00:00Z", 24, T)).toBe(-2); expect(slaRestanteHoras("x", null, T)).toBeNull(); });
  it("desvio percentual", () => { expect(desvioPct(6.6, 6)).toBe(10); });
});
describe("calibração automática", () => {
  const b = { codigo: "X", pontos_atual: 20, pontos_padrao: 20, bloqueio_duro: false, aprovados: 0, reprovados: 0, ultima_calibracao: null };
  it("≥ 90% aprovados em ≥ 20 casos baixa 20%, nunca abaixo da metade", () => {
    expect(calibrar([{ ...b, aprovados: 18, reprovados: 2 }], T)[0]!.pontos_depois).toBe(16);
    expect(calibrar([{ ...b, pontos_atual: 10, aprovados: 20 }], T)).toEqual([]);
  });
  it("≤ 30% aprovados sobe 20%, até 1,5× do padrão", () => { expect(calibrar([{ ...b, aprovados: 2, reprovados: 18 }], T)[0]!.pontos_depois).toBe(24); });
  it("menos de 20 casos, bloqueio duro ou carência de 7 dias não ajustam", () => {
    expect(calibrar([{ ...b, aprovados: 19 }], T)).toEqual([]);
    expect(calibrar([{ ...b, aprovados: 30, bloqueio_duro: true }], T)).toEqual([]);
    expect(calibrar([{ ...b, aprovados: 30, ultima_calibracao: "2026-11-20T00:00:00Z" }], T)).toEqual([]);
  });
});
