import { describe, it, expect } from "vitest";
import { PERGUNTAS_SATISFACAO, indicadoresSatisfacao, podeResponder, validarPesquisa, ehCritica } from "./satisfacao-cliente";
const todas = (n: number) => Object.fromEntries(PERGUNTAS_SATISFACAO.map((p) => [p.id, n]));
describe("satisfação do cliente", () => {
  it("tem pelo menos 10 perguntas", () => expect(PERGUNTAS_SATISFACAO.length).toBeGreaterThanOrEqual(10));
  it("exige todas as perguntas de 1 a 5 e recomendação 0 a 10", () => {
    expect(validarPesquisa({ respostas: todas(5), nps: 10 })).toBeNull();
    expect(validarPesquisa({ respostas: { ...todas(5), pontualidade: 0 }, nps: 10 })).not.toBeNull();
    expect(validarPesquisa({ respostas: todas(5), nps: 11 })).not.toBeNull();
  });
  it("NPS = promotores − detratores", () => {
    const r = indicadoresSatisfacao([{ respostas: todas(5), nps: 10, created_at: "2026-01-05" }, { respostas: todas(3), nps: 9, created_at: "2026-01-06" }, { respostas: todas(1), nps: 3, created_at: "2026-02-01" }, { respostas: todas(4), nps: 7, created_at: "2026-02-02" }]);
    expect(r.nps).toBe(25); expect(r.media).toBe(3.25); expect(r.evolucao.map((e) => e.mes)).toEqual(["2026-01", "2026-02"]); expect(r.criticas).toBe(1);
  });
  it("sem respostas fica sem base", () => expect(indicadoresSatisfacao([]).nps).toBeNull());
  it("nota 2 ou recomendação 6 é crítica", () => { expect(ehCritica({ respostas: { a: 2 }, nps: 10 })).toBe(true); expect(ehCritica({ respostas: { a: 3 }, nps: 6 })).toBe(true); expect(ehCritica({ respostas: { a: 3 }, nps: 7 })).toBe(false); });
  it("uma resposta a cada 30 dias", () => { const t = Date.parse("2026-03-01T00:00:00Z"); expect(podeResponder("2026-02-10T00:00:00Z", t).ok).toBe(false); expect(podeResponder("2026-01-29T00:00:00Z", t).ok).toBe(true); });
});

import { resolverConfig, deveLembrar, validarPerguntas, CONFIG_PADRAO } from "./satisfacao-cliente";
describe("configuração e lembretes", () => {
  it("contrato sobrepõe o padrão e herda perguntas", () => {
    const c = resolverConfig({ intervalo_dias: 60 }, { nota_critica: 3, perguntas: [] });
    expect(c.intervaloDias).toBe(60); expect(c.notaCritica).toBe(3); expect(c.perguntas.length).toBe(12);
  });
  it("critério crítico por contrato", () => expect(ehCritica({ respostas: { a: 3 }, nps: 8 }, { notaCritica: 3, npsCritico: 6 })).toBe(true));
  it("exige 10 perguntas ativas", () => expect(validarPerguntas(CONFIG_PADRAO.perguntas.slice(0, 9))).not.toBeNull());
  it("lembrete respeita intervalo e máximo", () => {
    const t = Date.parse("2026-03-01T00:00:00Z"), c = { ...CONFIG_PADRAO, lembreteIntervaloDias: 7, lembreteMax: 2 };
    expect(deveLembrar(c, null, [], t)).toBe(true);
    expect(deveLembrar(c, null, ["2026-02-25T00:00:00Z"], t)).toBe(false);
    expect(deveLembrar(c, null, ["2026-02-20T00:00:00Z"], t)).toBe(true);
    expect(deveLembrar(c, null, ["2026-02-01T00:00:00Z", "2026-02-10T00:00:00Z"], t)).toBe(false);
    expect(deveLembrar(c, "2026-02-20T00:00:00Z", [], t)).toBe(false);
    expect(deveLembrar({ ...c, lembreteAtivo: false }, null, [], t)).toBe(false);
  });
});
