import { describe, expect, it } from "vitest";
import { indicadoresChamados, prazosDoChamado, prioridade, proximosStatus, situacaoPrazo, somarHorasUteis } from "./chamados";

describe("prioridade Impacto × Urgência", () => {
  it("alto+alta = P1, médio+média = P3, baixo+baixa = P4", () => {
    expect(prioridade("alto", "alta")).toBe("P1");
    expect(prioridade("medio", "media")).toBe("P3");
    expect(prioridade("baixo", "baixa")).toBe("P4");
    expect(prioridade("alto", "media")).toBe("P2");
  });
});

describe("prazo em horas úteis (seg–sex 8h–18h, Brasília)", () => {
  it("dentro do dia", () => {
    expect(somarHorasUteis(new Date("2026-11-18T12:00:00Z"), 4).toISOString()).toBe("2026-11-18T16:00:00.000Z"); // 9h → 13h
  });
  it("passa para o dia seguinte", () => {
    expect(somarHorasUteis(new Date("2026-11-18T19:00:00Z"), 4).toISOString()).toBe("2026-11-19T13:00:00.000Z"); // 16h + 2h hoje + 2h amanhã = 10h
  });
  it("aberto na sexta à noite conta a partir de segunda 8h", () => {
    expect(somarHorasUteis(new Date("2026-11-20T23:00:00Z"), 1).toISOString()).toBe("2026-11-23T12:00:00.000Z");
  });
  it("setor sem SLA fica pendente", () => {
    expect(prazosDoChamado(new Date(), "P1", [])).toBeNull();
  });
});

describe("transições de status", () => {
  const base = { reaberturas: 0, resolvido_em: "2026-11-10T12:00:00Z", encerrado_em: null };
  const agora = new Date("2026-11-18T12:00:00Z");
  it("solicitante reabre uma vez em até 15 dias", () => {
    expect(proximosStatus({ ...base, status: "resolvido" }, { atende: false, dono: true }, agora)).toEqual(["encerrado", "reaberto"]);
    expect(proximosStatus({ ...base, status: "resolvido", reaberturas: 1 }, { atende: false, dono: true }, agora)).toEqual(["encerrado"]);
    expect(proximosStatus({ ...base, status: "encerrado", resolvido_em: "2026-10-01T12:00:00Z" }, { atende: false, dono: true }, agora)).toEqual([]);
  });
  it("atendente não encerra direto; resolve primeiro", () => {
    expect(proximosStatus({ ...base, status: "em_atendimento" }, { atende: true, dono: false })).not.toContain("encerrado");
  });
});

describe("SLA", () => {
  const ini = "2026-11-18T12:00:00Z", prazo = "2026-11-18T22:00:00Z";
  it("alertas em 75% e 90%", () => {
    expect(situacaoPrazo(ini, prazo, null, new Date("2026-11-18T19:00:00Z"))).toBe("no_prazo");
    expect(situacaoPrazo(ini, prazo, null, new Date("2026-11-18T19:30:00Z"))).toBe("alerta_75");
    expect(situacaoPrazo(ini, prazo, null, new Date("2026-11-18T21:00:00Z"))).toBe("alerta_90");
    expect(situacaoPrazo(ini, prazo, null, new Date("2026-11-18T23:00:00Z"))).toBe("estourado");
    expect(situacaoPrazo(ini, prazo, "2026-11-18T21:59:00Z")).toBe("cumprido");
  });
  it("indicadores", () => {
    const k = indicadoresChamados([
      { setor_id: "a", status: "resolvido", created_at: ini, prazo_resposta: "2026-11-18T13:00:00Z", prazo_solucao: prazo, respondido_em: "2026-11-18T12:30:00Z", resolvido_em: "2026-11-18T14:00:00Z", reaberturas: 0 },
      { setor_id: "a", status: "em_atendimento", created_at: ini, prazo_resposta: "2026-11-18T13:00:00Z", prazo_solucao: prazo, respondido_em: "2026-11-18T14:00:00Z", resolvido_em: null, reaberturas: 0 },
    ], new Date("2026-11-19T00:00:00Z"));
    expect(k.backlog).toBe(1);
    expect(k.atrasados).toBe(1);
    expect(k.slaRespostaPct).toBe(50);
    expect(k.slaSolucaoPct).toBe(100);
    expect(k.tmrHoras).toBe(2);
  });
});
