import { describe, it, expect } from "vitest";
import { estadoSino, type ConsultaSino } from "./sino-estado";
const c = (p: Partial<ConsultaSino> & { chave: string }): ConsultaSino => ({ rotulo: p.chave, habilitada: true, pendente: false, erro: false, ...p });
describe("estadoSino", () => {
  it("tudo em dia só com todas as consultas concluídas e zero itens", () => {
    expect(estadoSino([c({ chave: "a" }), c({ chave: "b" })], 0).tudoEmDia).toBe(true);
  });
  it("não mostra tudo em dia enquanto alguma consulta carrega", () => {
    const e = estadoSino([c({ chave: "a" }), c({ chave: "b", pendente: true })], 0);
    expect(e.carregando).toBe(true); expect(e.tudoEmDia).toBe(false);
  });
  it("falha parcial impede tudo em dia e é listada", () => {
    const e = estadoSino([c({ chave: "a" }), c({ chave: "robo", erro: true })], 0);
    expect(e.tudoEmDia).toBe(false); expect(e.falhas.map((f) => f.chave)).toEqual(["robo"]);
  });
  it("consulta desabilitada não conta", () => {
    expect(estadoSino([c({ chave: "a" }), c({ chave: "b", habilitada: false, pendente: true })], 0).tudoEmDia).toBe(true);
  });
  it("com itens nunca é tudo em dia", () => {
    expect(estadoSino([c({ chave: "a" })], 2).tudoEmDia).toBe(false);
  });
});
