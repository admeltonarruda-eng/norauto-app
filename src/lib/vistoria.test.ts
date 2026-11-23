import { describe, it, expect } from "vitest";
import { avariasNovas, entregaDoRetorno, pendenciasVistoria, POSICOES } from "./vistoria";
const todas = Object.fromEntries(POSICOES.map((p) => [p.id, "x.jpg"]));
describe("vistoria", () => {
  it("exige as 6 fotos, km, nome e aceite", () => {
    expect(pendenciasVistoria({ fotos: {}, km: null, aceiteNome: "", aceito: false })).toHaveLength(9);
    expect(pendenciasVistoria({ fotos: todas, km: 1000, aceiteNome: "Ana", aceito: true })).toEqual([]);
  });
  it("avaria já registrada na entrega não é nova", () => {
    expect(avariasNovas([{ local: "Frente", descricao: "Risco  no para-choque" }], [{ local: "frente", descricao: "risco no para-choque" }, { local: "Traseira", descricao: "Amassado" }])).toEqual([{ local: "Traseira", descricao: "Amassado" }]);
  });
  it("retorno compara com a última entrega anterior", () => {
    const l = [{ tipo: "entrega", realizada_em: "2026-01-01" }, { tipo: "entrega", realizada_em: "2026-03-01" }, { tipo: "entrega", realizada_em: "2026-06-01" }];
    expect(entregaDoRetorno(l, { tipo: "retorno", realizada_em: "2026-05-01" })?.realizada_em).toBe("2026-03-01");
  });
});

import { historicoAvarias } from "./vistoria";
describe("histórico de avarias", () => {
  it("marca a primeira vez e guarda a foto da posição", () => {
    const base = { km: 1, contract_id: "c1" };
    const h = historicoAvarias([
      { ...base, id: "2", tipo: "retorno", realizada_em: "2026-02-01", fotos: { frente: "f2.jpg" }, avarias: [{ local: "Frente", descricao: "Risco" }, { local: "Traseira", descricao: "Amassado" }] },
      { ...base, id: "1", tipo: "entrega", realizada_em: "2026-01-01", fotos: { frente: "f1.jpg" }, avarias: [{ local: "Frente", descricao: "risco" }] },
    ]);
    expect(h.map((l) => [l.vistoriaId, l.avaria.local, l.primeiraVez, l.primeiraEm, l.foto])).toEqual([
      ["2", "Traseira", true, "2026-02-01", null],
      ["2", "Frente", false, "2026-01-01", "f2.jpg"],
      ["1", "Frente", true, "2026-01-01", "f1.jpg"],
    ]);
  });
});

import { compararAvarias } from "./vistoria";
describe("comparação entrega × retorno", () => {
  it("separa novas, já existentes e que não constam no retorno", () => {
    const c = compararAvarias([{ local: "Frente", descricao: "Risco" }, { local: "Interior", descricao: "Banco rasgado" }], [{ local: "frente", descricao: "risco" }, { local: "Traseira", descricao: "Amassado" }]);
    expect(c.novas.map((a) => a.local)).toEqual(["Traseira"]);
    expect(c.existentes.map((a) => a.local)).toEqual(["frente"]);
    expect(c.naoConstam.map((a) => a.local)).toEqual(["Interior"]);
  });
});
