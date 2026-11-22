import { describe, expect, it } from "vitest";
import { encontrarDuplicados, mesmoAbastecimento, type LancDup } from "./duplicidade-abastecimento";

const l = (id: string, o: Partial<LancDup>): LancDup => ({ id, placa: "ABC1D23", data: "2026-03-03", litros: 39, valor_total: 272.61, km: null, origem: "planilha_sharepoint", ...o });

describe("duplicidade de abastecimentos", () => {
  it("Monday com litros ÷10 repete a planilha: exclui o Monday com alta confiança", () => {
    const r = encontrarDuplicados([l("p", {}), l("m", { origem: "monday", litros: 3.9 })]);
    expect(r).toHaveLength(1);
    expect(r[0]!.manter.id).toBe("p");
    expect(r[0]!.excluir.id).toBe("m");
    expect(r[0]!.confianca).toBe("alta");
  });
  it("duas linhas idênticas da planilha ficam só para revisão", () => {
    const r = encontrarDuplicados([l("a", {}), l("b", {})]);
    expect(r[0]!.confianca).toBe("media");
  });
  it("km diferente é outro abastecimento", () => {
    expect(mesmoAbastecimento(l("a", { km: 1000 }), l("b", { km: 1300, origem: "monday" }))).toBeNull();
  });
  it("dia diferente não é duplicidade", () => {
    expect(encontrarDuplicados([l("a", {}), l("b", { data: "2026-03-04", origem: "monday" })])).toHaveLength(0);
  });
  it("lançamento conferido (ignorar) não é excluído", () => {
    expect(encontrarDuplicados([l("p", {}), l("m", { origem: "monday" })], new Set(["m"]))).toHaveLength(0);
  });
});
