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
