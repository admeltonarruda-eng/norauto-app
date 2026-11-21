import { describe, it, expect } from "vitest";
import { criteriosFatura, mesDoNome } from "./fatura-posto-criterios";
const ext = { emitente_nome: "Posto X", emitente_cnpj: "11.111.111/0001-11", nota_fiscal: "1", periodo_inicio: "2026-11-01", periodo_fim: "2026-11-15", total_valor: 650,
  linhas: [{ data: "2026-11-03", placa: "ABC1D23", motorista: null, cupom: "1", produto: "DIESEL S10", litros: 100, preco_unitario: 6.5, valor: 650, km: 1000 }] };
const posto = { nome: "Posto X", cnpj: "11111111000111", preco_litro: 6.5 };
const base = { ext, arquivo: "posto_11-2026.pdf", posto, historico: [], hoje: "2026-11-21" };
describe("validação cruzada da fatura", () => {
  it("tudo coerente: sem divergência", () => expect(criteriosFatura(base)).toEqual([]));
  it("CNPJ de outro posto", () => expect(criteriosFatura({ ...base, posto: { ...posto, cnpj: "22222222000122" } })[0]?.criterio).toBe("posto"));
  it("total diferente da soma", () => expect(criteriosFatura({ ...base, ext: { ...ext, total_valor: 700 } }).some((d) => d.criterio === "valores")).toBe(true));
  it("linha fora do período", () => expect(criteriosFatura({ ...base, ext: { ...ext, periodo_fim: "2026-11-02" } }).some((d) => d.criterio === "periodo")).toBe(true));
  it("nome do arquivo de outro mês", () => expect(criteriosFatura({ ...base, arquivo: "posto_09-2026.pdf" }).some((d) => d.criterio === "arquivo")).toBe(true));
  it("preço 15% acima do padrão", () => expect(criteriosFatura({ ...base, posto: { ...posto, preco_litro: 5 } }).some((d) => d.criterio === "historico")).toBe(true));
  it("mês no nome", () => { expect(mesDoNome("FATURA NOV2026.pdf")).toBe("2026-11"); expect(mesDoNome("x_2026-03.xlsx")).toBe("2026-03"); });
});
