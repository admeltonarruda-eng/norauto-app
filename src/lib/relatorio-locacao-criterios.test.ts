import { describe, it, expect } from "vitest";
import { criteriosRelatorioLocacao, bloqueiaLoc } from "./relatorio-locacao-criterios";
const l = (placa: string, km: number | null, extra = {}) => ({ placa, km, situacao: "LOCADO", termino: null, ...extra }) as never;
const v = (km: number, contract_id: string | null = "c1") => ({ id: "v", placa: "X", km_atual: km, contract_id }) as never;
const item = (placa: string, km: number, veicKm: number, extra = {}) => ({ l: l(placa, km), veiculo: v(veicKm), acao: "atualizar", contratoNovo: "c1", mudaContrato: false, ...extra }) as never;
const base = (itens: never[], extra = {}) => ({ plano: { itens, foraDoRelatorio: [], dataRelatorio: "2026-11-20" }, grupos: [], contratos: [{ id: "c1", status: "ativo" }] as never, arquivo: "relatorio_11-2026.xlsx", anteriores: [], hoje: "2026-11-21", ...extra });
describe("validação cruzada do relatório de locação", () => {
  it("coerente: nada", () => expect(criteriosRelatorioLocacao(base([item("A", 1000, 900)]))).toEqual([]));
  it("troca de contrato bloqueia", () => expect(bloqueiaLoc(criteriosRelatorioLocacao(base([item("A", 1000, 900, { mudaContrato: true })])))).toBe(true));
  it("salto de km acima de 50 mil bloqueia", () => expect(bloqueiaLoc(criteriosRelatorioLocacao(base([item("A", 80000, 1000)])))).toBe(true));
  it("km abaixo só sinaliza", () => { const a = criteriosRelatorioLocacao(base([item("A", 500, 900)])); expect(a.length).toBe(1); expect(bloqueiaLoc(a)).toBe(false); });
  it("relatório mais antigo que o último bloqueia", () => expect(bloqueiaLoc(criteriosRelatorioLocacao(base([item("A", 1000, 900)], { anteriores: [{ data_relatorio: "2026-11-25", qtd_linhas: 1, created_at: "" }] })))).toBe(true));
  it("nome do arquivo de outro mês bloqueia", () => expect(criteriosRelatorioLocacao(base([item("A", 1000, 900)], { arquivo: "rel_09-2026.xlsx" })).some((a) => a.criterio === "arquivo" && a.nivel === "bloqueia")).toBe(true));
  it("quantidade fora do padrão sinaliza", () => { const ant = [10, 10, 10].map((q) => ({ data_relatorio: "2026-10-01", qtd_linhas: q, created_at: "" })); const a = criteriosRelatorioLocacao(base([item("A", 1000, 900)], { anteriores: ant })); expect(a.find((x) => x.criterio === "historico")?.nivel).toBe("sinaliza"); });
  it("contrato ambíguo bloqueia", () => expect(bloqueiaLoc(criteriosRelatorioLocacao(base([item("A", 1000, 900)], { grupos: [{ chave: "k", cliente: "X", cnpj: "", contratoComercial: "1", qtd: 1, contract_id: null, como: null, candidatos: ["a", "b"] }] })))).toBe(true));
});
