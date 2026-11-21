import { describe, it, expect } from "vitest";
import { criteriosFolha, bloqueia } from "./folha-criterios";
const h = (c: string, t: number, r: number) => ({ empresa: "NRT", tipo: "folha", competencia: `${c}-01`, total: t, registros: r });
const base = { tipo: "folha" as const, arquivo: "folha_NRT_10-2026.pdf", empresaArquivo: "NRT", empresa: "NRT", competenciaArquivo: "2026-10-01", competencia: "2026-10-01",
  totalLido: 100000, totalEsperado: 100000, registros: 50, historico: [h("2026-08", 98000, 49), h("2026-09", 101000, 51)], hoje: "2026-11-21" };
describe("validação cruzada da folha", () => {
  it("coerente: nada", () => expect(criteriosFolha(base)).toEqual([]));
  it("empresa do arquivo diferente bloqueia", () => expect(bloqueia(criteriosFolha({ ...base, empresa: "LOG", arquivo: "folha.pdf" }))).toBe(true));
  it("competência diferente bloqueia", () => expect(bloqueia(criteriosFolha({ ...base, competencia: "2026-09-01", arquivo: "f.pdf" }))).toBe(true));
  it("nome do arquivo de outro mês bloqueia", () => expect(criteriosFolha({ ...base, arquivo: "folha_09-2026.pdf" }).some((a) => a.criterio === "arquivo")).toBe(true));
  it("total divergente bloqueia", () => expect(bloqueia(criteriosFolha({ ...base, totalEsperado: 90000 }))).toBe(true));
  it("total 30% fora do histórico só sinaliza", () => { const a = criteriosFolha({ ...base, totalLido: 150000, totalEsperado: 150000 }); expect(a.some((x) => x.criterio === "historico")).toBe(true); expect(bloqueia(a)).toBe(false); });
});
