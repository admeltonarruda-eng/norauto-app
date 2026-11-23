import { describe, expect, it } from "vitest";
import { conciliar, validarCompetencia } from "./folha-tomador";

const funcs = [
  { id: "a", nome: "Pablo Costa Teixeira", liquido: 115.92, tomador_id: "t" },
  { id: "b", nome: "Pablo Costa Teixeira", liquido: 1984.47, tomador_id: "t" },
];

describe("comprovante pagando mais de uma linha da folha", () => {
  it("casa um comprovante de 2.100,39 com as duas linhas (115,92 + 1.984,47)", () => {
    const p = conciliar(funcs, [{ id: "c1", favorecido: "PABLO COSTA TEIXEIRA", valor: 2100.39 }]);
    expect(p.map((x) => x.funcId).sort()).toEqual(["a", "b"]);
    expect(p.every((x) => x.compId === "c1" && x.status === "validado")).toBe(true);
  });
  it("não casa quando a soma não bate com o comprovante", () => {
    const p = conciliar(funcs, [{ id: "c1", favorecido: "PABLO COSTA TEIXEIRA", valor: 3026.24 }]);
    expect(p.filter((x) => x.status === "validado")).toEqual([]);
  });
  it("conferência não aponta pendência quando a soma bate", () => {
    const pend = validarCompetencia({ funcionarios: funcs, tomadores: [], rateios: [], rubricasSemClasse: [],
      comprovantes: [{ id: "c1", favorecido: "PABLO", valor: 2100.39, funcionario_id: "a", funcionarios_extra: ["b"], status: "validado" }] });
    expect(pend.filter((x) => /sem_comprovante|valor:/.test(x.chave))).toEqual([]);
  });
  it("conferência aponta divergência quando a soma não bate", () => {
    const pend = validarCompetencia({ funcionarios: funcs, tomadores: [], rateios: [], rubricasSemClasse: [],
      comprovantes: [{ id: "c1", favorecido: "PABLO", valor: 2000, funcionario_id: "a", funcionarios_extra: ["b"], status: "validado" }] });
    expect(pend.map((x) => x.chave).sort()).toEqual(["valor:a", "valor:b"]);
  });
});

describe("conferência por pessoa", () => {
  it("soma linha negativa de outro tomador da mesma matrícula", () => {
    const funcs = [
      { id: "a", nome: "Antonio Sandro Meireles da Trindade", matricula: "82", liquido: 1945.36 },
      { id: "b", nome: "Antonio Sandro Meireles da Trindade", matricula: "82", liquido: -18.69 },
    ];
    const p = conciliar(funcs, [{ id: "c1", favorecido: "Antonio Sandro Meireles da Tri", valor: 1926.67 }]);
    expect(p.map((x) => x.funcId).sort()).toEqual(["a", "b"]);
    expect(p.every((x) => x.status === "validado")).toBe(true);
  });
});
