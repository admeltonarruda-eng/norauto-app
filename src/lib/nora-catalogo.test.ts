import { describe, it, expect } from "vitest";
import { montarConsulta, agregar, tabelasPermitidas } from "./nora-catalogo";
describe("catálogo da Nora", () => {
  it("financeiro, folha e medições só para admin e gerente geral", () => {
    expect(tabelasPermitidas(["analista"])).not.toContain("fin_lancamentos");
    expect(tabelasPermitidas(["gerente_geral"])).toContain("fin_lancamentos");
    expect(montarConsulta("folha_funcionarios", ["gestor"], {})).toEqual({ erro: "sem_permissao" });
  });
  it("recusa tabela ou coluna fora do catálogo", () => {
    expect("erro" in montarConsulta("profiles", ["admin"], {})).toBe(true);
    expect("erro" in montarConsulta("contracts", ["admin"], { colunas: ["senha"] })).toBe(true);
  });
  it("filtro por nome do cliente vira junção obrigatória", () => {
    const r = montarConsulta("manut_veiculos", ["admin"], { colunas: ["placa"], filtros: [{ coluna: "contracts.contratada", op: "ilike", valor: "Albras" }] });
    expect("query" in r && r.query).toContain("contracts!inner(contratada)");
  });
  it("agrega quantidade e soma por grupo", () => {
    const g = agregar([{ f: "A", v: 10 }, { f: "A", v: 5 }, { f: "B", v: 1 }], "f", ["v"]);
    expect(g[0]).toEqual({ grupo: "A", quantidade: 2, somas: { v: 15 } });
  });
});
