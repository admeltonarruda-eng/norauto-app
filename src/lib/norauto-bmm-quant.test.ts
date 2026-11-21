import { describe, it, expect } from "vitest";
import items from "./__fixtures__/bmm-quant-nov-2026.json";
import { groupPdfLines, parseNorautoBmm, conferirBmm } from "./norauto-bmm-pdf";
import { competenciaDoBmm } from "./bm-lote";

describe("BMM Quant Brasil NOV/2026", () => {
  const b = parseNorautoBmm(groupPdfLines(items as never))!;
  it("lê mês, período e total", () => {
    expect(competenciaDoBmm(b)).toBe("NOV/2026");
    expect([b.periodoInicio, b.periodoFim, b.totalBm]).toEqual(["2026-10-16", "2026-11-15", 3300]);
  });
  it("quantidade vem da coluna QUANTIDADE, não do nº do item", () => {
    expect(b.itens.map((i) => i.quantidade)).toEqual([1, 0]);
  });
  it("sem divergências contra o contrato", () => {
    expect(conferirBmm(b, { numeroContrato: "CTR007.2026", codSap: null, cnpj: null, competencia: "NOV/2026", periodoInicio: "2026-10-16", periodoFim: "2026-11-15" } as never)).toEqual([]);
  });
});
