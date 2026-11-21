import { describe, it, expect } from "vitest";
import { alertasEventoLote } from "./bm-lote";
describe("avisos do leitor BMM", () => {
  it("saldo negativo e placa repetida avisam", () => {
    expect(alertasEventoLote({ acao: "conferido", divergencias: [{ severidade: "alerta", mensagem: "Saldo a realizar negativo (R$ -1,00)." }, { severidade: "alerta", mensagem: "Placa repetida no boletim: ABC1D23." }] }).sort()).toEqual(["duplicado", "saldo"]);
  });
  it("BM já lançado avisa como duplicado; soma das linhas não avisa", () => {
    expect(alertasEventoLote({ acao: "falhou", detalhe: "Este boletim já foi lançado nesta medição." })).toEqual(["duplicado"]);
    expect(alertasEventoLote({ acao: "conferido", divergencias: [{ severidade: "critica", mensagem: "A soma das linhas difere" }] })).toEqual([]);
  });
});
