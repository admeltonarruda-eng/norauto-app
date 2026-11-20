import { describe, expect, it } from "vitest";
import { definicoesPara, fmtGeracao, linhasCabecalho, linhasRodape, VERSAO_LAYOUT } from "./relatorio-contrato";

describe("contrato de relatório", () => {
  it("data e hora de geração no padrão dd/mm/aaaa hh:mm de Brasília", () => {
    expect(fmtGeracao(new Date("2026-11-20T17:07:00Z"))).toBe("20/11/2026 14:07");
  });
  it("cabeçalho traz módulo, período, filtros, geração, usuário e versão", () => {
    const l = linhasCabecalho({ titulo: "X", modulo: "Frota", periodo: "01/11/2026 a 30/11/2026", filtros: ["Placa: ABC1234"], usuario: "Elton", geradoEm: new Date("2026-11-20T17:07:00Z") });
    expect(l).toEqual(["Módulo: Frota", "Período de referência: 01/11/2026 a 30/11/2026", "Filtros aplicados: Placa: ABC1234", `Gerado em 20/11/2026 14:07 por Elton · ${VERSAO_LAYOUT}`]);
  });
  it("sem filtros e sem período deixa isso explícito", () => {
    const l = linhasCabecalho({ titulo: "X" });
    expect(l[1]).toBe("Período de referência: todo o histórico disponível");
    expect(l[2]).toBe("Filtros aplicados: nenhum");
  });
  it("rodapé define as métricas presentes e a fonte", () => {
    const m = definicoesPara(["Valor líquido", "Glosa"]);
    expect(m.map((x) => x.nome)).toEqual(["Glosa", "Valor líquido"]);
    expect(linhasRodape({ titulo: "X", metricas: m, fonte: "Medições" }).at(-1)).toBe("Fonte do dado: Medições");
  });
});
