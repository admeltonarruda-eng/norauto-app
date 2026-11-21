import { describe, it, expect } from "vitest";
import { podeAutorizar, totalAutorizacao, validarAvaliacao, osAvaliavel, osAutorizavel, validarDecisao } from "./nora-cliente";
const dia = 86_400_000, agora = Date.parse("2026-11-21T12:00:00Z");
describe("nora-cliente", () => {
  it("qualquer e-mail verificado autoriza; sem e-mail, não", () => {
    expect(podeAutorizar("outro@cliente.com")).toBe(true);
    expect(podeAutorizar(null)).toBe(false);
    expect(podeAutorizar("")).toBe(false);
  });
  it("total pela soma dos itens; sem itens usa a O.S.; sem base fica null", () => {
    expect(totalAutorizacao([{ descricao: "Pastilha", quantidade: 2, valorUnitario: 150.5 }, { descricao: "Mão de obra", quantidade: 1, valorUnitario: 200 }], 999)).toBe(501);
    expect(totalAutorizacao([], 320)).toBe(320);
    expect(totalAutorizacao([{ descricao: "x", quantidade: 1, valorUnitario: null }], null)).toBeNull();
  });
  it("nota entre 1 e 5", () => {
    expect(validarAvaliacao(5, "")).toBeNull();
    expect(validarAvaliacao(0, "")).not.toBeNull();
    expect(validarAvaliacao(6, "")).not.toBeNull();
  });
  it("avalia O.S. concluída há até 30 dias e uma única vez", () => {
    const os = { status: "concluida", concluida_em: new Date(agora - 30 * dia).toISOString() };
    expect(osAvaliavel(os, false, agora)).toBe(true);
    expect(osAvaliavel({ ...os, concluida_em: new Date(agora - 31 * dia).toISOString() }, false, agora)).toBe(false);
    expect(osAvaliavel(os, true, agora)).toBe(false);
    expect(osAvaliavel({ status: "aberta", concluida_em: null }, false, agora)).toBe(false);
  });
  it("autoriza só O.S. aberta ou em execução sem decisão", () => {
    expect(osAutorizavel({ status: "aberta" }, false)).toBe(true);
    expect(osAutorizavel({ status: "concluida" }, false)).toBe(false);
    expect(osAutorizavel({ status: "aberta" }, true)).toBe(false);
  });
  it("recusa exige motivo", () => {
    expect(validarDecisao("recusada", "")).not.toBeNull();
    expect(validarDecisao("recusada", "caro")).toBeNull();
    expect(validarDecisao("autorizada", "")).toBeNull();
  });
});
