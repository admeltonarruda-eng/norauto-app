import { describe, it, expect } from "vitest";
import { converter, numeroBr, dataIso, situacaoPorDecisao, sugerirMapeamento } from "./importacao";

const cab = ["Data", "Hora", "Placa", "Posto", "Produto", "Litros", "Preço", "NF"];
const m = sugerirMapeamento(cab);
describe("importação", () => {
  it("formatos brasileiros", () => { expect(numeroBr("1.234,567")).toBe(1234.567); expect(dataIso("05/03/2026")).toBe("2026-03-05"); });
  it("preço com 4 casas é erro de formato", () => expect(converter([["05/03/2026", "08:00", "ABC1D23", "P", "Diesel", "10", "6,5234", ""]], m)[0]!.erros).toContain("Preço com mais de 3 casas decimais"));
  it("obrigatórios ausentes", () => expect(converter([["", "", "", "", "", "", "", ""]], m)[0]!.erros.length).toBeGreaterThanOrEqual(6));
  it("nota repetida no arquivo é rejeitada", () => { const r = ["05/03/2026", "08:00", "ABC1D23", "P", "Diesel", "10", "6,5", "123"]; expect(converter([r, r], m)[1]!.erros[0]).toMatch(/duplicada/); });
  it("bloqueio duro rejeita; retido vai à fila", () => { expect(situacaoPorDecisao("retido", true)).toBe("rejeitada"); expect(situacaoPorDecisao("retido", false)).toBe("retida"); expect(situacaoPorDecisao("ressalva", false)).toBe("aprovada"); });
});
