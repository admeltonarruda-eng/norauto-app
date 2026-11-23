import { describe, it, expect } from "vitest";
import { alertasFilaCupons } from "./saude-robos";
const agora = new Date("2026-11-23T12:00:00Z");
describe("alertasFilaCupons", () => {
  it("fila parada há mais de 2 h avisa com a quantidade", () => {
    const a = alertasFilaCupons({ naFila: 622, ultimaLeitura: "2026-11-23T09:00:00Z", erros: 0, erros24h: 0, ultimaExecucao: "2026-11-23T11:50:00Z", agora });
    expect(a).toHaveLength(1); expect(a[0]!.tipo).toBe("sem_progresso"); expect(a[0]!.quantidade).toBe(622);
  });
  it("leitura nas últimas 2 h não avisa", () => {
    expect(alertasFilaCupons({ naFila: 600, ultimaLeitura: "2026-11-23T11:00:00Z", erros: 0, erros24h: 0, ultimaExecucao: null, agora })).toHaveLength(0);
  });
  it("5 falhas em 24 h avisam", () => {
    const a = alertasFilaCupons({ naFila: 0, ultimaLeitura: null, erros: 5, erros24h: 5, ultimaExecucao: null, agora });
    expect(a.map((x) => x.tipo)).toEqual(["erros"]);
  });
  it("fila vazia sem falhas não avisa", () => {
    expect(alertasFilaCupons({ naFila: 0, ultimaLeitura: null, erros: 4, erros24h: 4, ultimaExecucao: null, agora })).toHaveLength(0);
  });
});

import { ritmoFilaCupons } from "./saude-robos";
describe("ritmoFilaCupons", () => {
  it("ritmo = média das últimas 3 horas com leitura e tempo para zerar", () => {
    const ag = new Date("2026-11-23T12:30:00Z");
    const l = [...Array(100).fill("2026-11-23T12:10:00Z"), ...Array(200).fill("2026-11-23T11:10:00Z"), ...Array(150).fill("2026-11-23T10:10:00Z")];
    const r = ritmoFilaCupons(l, 300, ag);
    expect(r.ritmo).toBe(150); expect(r.horasParaZerar).toBe(2);
  });
  it("sem leitura não estima", () => { expect(ritmoFilaCupons([], 10).horasParaZerar).toBeNull(); });
});
