import { describe, expect, test } from "bun:test";
import { conferirPlano, dataIso, lerPrioridade, montarPlano, resumoPorResponsavel, vencidosNoPlano } from "./sgg-plano";

const item = (o) => ({ descricao: "Renovar ASO", categoria: null, prioridade: null, responsavel: null, prazo: null, referencia: null, observacao: null, ...o });
const hoje = "2026-11-18";

describe("plano de ação a partir da relação de itens", () => {
  test("sem vencimento no arquivo: alta 7, média 30, baixa 60 dias", () => {
    const p = montarPlano([item({ prioridade: "alta" }), item({ descricao: "B", prioridade: "media" }), item({ descricao: "C", prioridade: "baixa" })], { hoje });
    expect(p.map((i) => i.prazo)).toEqual(["2026-11-25", "2026-12-18", "2027-01-17"]);
    expect(p.every((i) => i.prazoSugerido)).toBe(true);
  });
  test("sem prioridade vira média (30 dias) e fica marcada como sugerida", () => {
    const [i] = montarPlano([item()], { hoje });
    expect([i.prioridade, i.prioridadeSugerida, i.prazo]).toEqual(["media", true, "2026-12-18"]);
  });
  test("vencimento do arquivo prevalece (DD/MM/AAAA aceito)", () => {
    const [i] = montarPlano([item({ prazo: "05/12/2026", prioridade: "alta" })], { hoje });
    expect([i.prazo, i.prazoSugerido]).toEqual(["2026-12-05", false]);
  });
  test("prazos editados na tela valem para os itens sem vencimento", () => {
    const [i] = montarPlano([item({ prioridade: "alta" })], { hoje, prazos: { alta: 15, media: 30, baixa: 90 } });
    expect(i.prazo).toBe("2026-12-03");
  });
  test("responsável do arquivo prevalece; sem ele usa o padrão informado", () => {
    const p = montarPlano([item({ responsavel: "SESMT" }), item({ descricao: "B" })], { hoje, responsavelPadrao: "Técnico de segurança" });
    expect(p.map((i) => [i.responsavel, i.responsavelSugerido])).toEqual([["SESMT", false], ["Técnico de segurança", true]]);
  });
  test("item igual a ação aberta ou repetido no arquivo não entra marcado", () => {
    const p = montarPlano([item({ descricao: "Renovar  ASO!" }), item({ descricao: "Treinar NR-35" }), item({ descricao: "treinar nr 35" })], { hoje, abertas: ["renovar aso"] });
    expect(p.map((i) => [i.duplicado, i.incluir])).toEqual([["aberta", false], [null, true], ["arquivo", false]]);
  });
  test("linha sem descrição é descartada", () => {
    expect(montarPlano([item({ descricao: "  " }), item()], { hoje }).length).toBe(1);
  });
  test("conferência exige responsável e vencimento nos itens incluídos", () => {
    const p = montarPlano([item(), item({ descricao: "B" })], { hoje });
    expect(conferirPlano(p)).toEqual(["Item 1: informe o responsável.", "Item 2: informe o responsável."]);
    p[1].incluir = false; p[0].responsavel = "Ana";
    expect(conferirPlano(p)).toEqual([]);
  });
  test("vencimento antigo do arquivo é contado como vencido", () => {
    expect(vencidosNoPlano(montarPlano([item({ prazo: "2026-10-01" }), item({ descricao: "B" })], { hoje }), hoje)).toBe(1);
  });
  test("leitura de prioridade e data", () => {
    expect(["Crítica", "URGENTE", "Média", "3", "x"].map(lerPrioridade)).toEqual(["alta", "alta", "media", "baixa", null]);
    expect([dataIso("2026-02-30"), dataIso("31/12/26"), dataIso("abc")]).toEqual([null, "2026-12-31", null]);
  });
  test("resumo por responsável ignora concluídas e ordena pelo vencimento mais próximo", () => {
    const r = resumoPorResponsavel([{ responsavel: "Ana", prazo: "2026-12-10" }, { responsavel: "Bia", prazo: "2026-11-20" }, { responsavel: "Ana", prazo: "2026-11-30" }, { responsavel: "Bia", prazo: "2026-11-01", status: "concluida" }]);
    expect(r).toEqual([{ responsavel: "Bia", itens: 1, proximo: "2026-11-20" }, { responsavel: "Ana", itens: 2, proximo: "2026-11-30" }]);
  });
});
