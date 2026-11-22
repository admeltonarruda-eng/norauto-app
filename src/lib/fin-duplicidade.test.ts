import { describe, expect, it } from "vitest";
import { encontrarDuplicadosFin, semDuplicadosFin, type LancFin } from "./fin-duplicidade";

const l = (id: string, o: Partial<LancFin>): LancFin => ({ id, empresa: "NRT", data: "2026-09-28", tipo: "saida", valor: 5473.61, descricao: "CARBANK - RAMPAGE", finalidade: "CDC", linha: 1, ...o });

describe("duplicidade financeira", () => {
  it("linhas vizinhas iguais = provável, mantém a primeira linha", () => {
    const r = encontrarDuplicadosFin([l("b", { linha: 11 }), l("a", { linha: 10 })]);
    expect(r[0]!.certeza).toBe("provavel");
    expect(r[0]!.manter.id).toBe("a");
    expect(r[0]!.repetidos.map((x) => x.id)).toEqual(["b"]);
  });
  it("linhas distantes = possível (exige confirmação)", () => {
    expect(encontrarDuplicadosFin([l("a", { linha: 10 }), l("b", { linha: 30 })])[0]!.certeza).toBe("possivel");
  });
  it("valor ou empresa diferente não é duplicidade", () => {
    expect(encontrarDuplicadosFin([l("a", {}), l("b", { valor: 10 })])).toHaveLength(0);
    expect(encontrarDuplicadosFin([l("a", {}), l("b", { empresa: "LOG" })])).toHaveLength(0);
  });
  it("já decidido não volta", () => {
    expect(encontrarDuplicadosFin([l("a", {}), l("b", { linha: 2 })], new Set(["b"]))).toHaveLength(0);
  });
  it("excluído sai dos totais", () => {
    expect(semDuplicadosFin([{ id: "a" }, { id: "b" }], new Set(["b"]))).toEqual([{ id: "a" }]);
  });
});
