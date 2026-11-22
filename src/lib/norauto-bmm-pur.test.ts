import { describe, it, expect } from "vitest";
import items from "./__fixtures__/bmm-pur-nov-2026.json";
import { groupPdfLines, parseNorautoBmm } from "./norauto-bmm-pdf";

describe("BMM 20 PUR NOV/2026 com retroativo de reajuste", () => {
  const b = parseNorautoBmm(groupPdfLines(items as never))!;
  it("total inclui o retroativo", () => { expect(b.totalBm).toBe(4801.34); });
  it("lê as três linhas, inclusive o retroativo 5 × R$ 166,89", () => {
    expect(b.itens.map((i) => [i.quantidade, i.total])).toEqual([[1, 3966.89], [0, 0], [5, 834.45]]);
  });
});
