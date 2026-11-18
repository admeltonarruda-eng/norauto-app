import { describe, expect, test } from "bun:test";
import { andamentoPlano, auditoriaDuplicada, compararNotas, conferirAuditoria, contarResultados, faltaParaConcluir, lerResultado, montarAuditoria, notaRecebidaPct, trocarResultado } from "./sgg-auditoria";
import { notaAtualizada } from "./sgg-requisitos";

const hoje = "2026-11-18";
const lido = (o) => ({ categoria: "Veículos", pergunta: "Extintor válido", resultado: "Atendido", peso: null, obrigatorio: null, referencia: null, observacao: null, acao_corretiva: null, responsavel: null, prazo: null, prioridade: null, ...o });

describe("auditoria lançada a partir do arquivo", () => {
  test("lê atendido, não atendido e não se aplica nas formas comuns", () => {
    expect(["Atendido", "Sim", "C", "OK", "Conforme"].map(lerResultado)).toEqual(Array(5).fill("conforme"));
    expect(["Não atendido", "NC", "Não", "Não conforme"].map(lerResultado)).toEqual(Array(4).fill("nao_conforme"));
    expect(["N/A", "NA", "Não se aplica", "Não aplicável"].map(lerResultado)).toEqual(Array(4).fill("na"));
    expect(lerResultado("talvez")).toBeNull();
  });
  test("não atendido vira ação; sem prazo no arquivo: alta 7, média 30, baixa 60 dias a partir de hoje", () => {
    const it = montarAuditoria([
      lido({ resultado: "NC", prioridade: "alta" }), lido({ pergunta: "B", resultado: "NC", prioridade: "média" }),
      lido({ pergunta: "C", resultado: "NC", prioridade: "baixa" }), lido({ pergunta: "D" }),
    ], { hoje });
    expect(it.map((i) => i.acao?.prazo ?? null)).toEqual(["2026-11-25", "2026-12-18", "2027-01-17", null]);
  });
  test("sem prioridade: obrigatório = alta (7 dias), demais = média (30 dias)", () => {
    const [a, b] = montarAuditoria([lido({ resultado: "NC", obrigatorio: true }), lido({ pergunta: "B", resultado: "NC" })], { hoje });
    expect([a.acao.prioridade, a.acao.prazo, b.acao.prioridade, b.acao.prazo]).toEqual(["alta", "2026-11-25", "media", "2026-12-18"]);
  });
  test("prazo e responsável do arquivo prevalecem; sem responsável usa o padrão", () => {
    const [a, b] = montarAuditoria([lido({ resultado: "NC", prazo: "10/12/2026", responsavel: "SESMT" }), lido({ pergunta: "B", resultado: "NC" })], { hoje, responsavelPadrao: "Gestor do contrato" });
    expect([a.acao.prazo, a.acao.prazoSugerido, a.acao.responsavel]).toEqual(["2026-12-10", false, "SESMT"]);
    expect([b.acao.responsavel, b.acao.responsavelSugerido]).toEqual(["Gestor do contrato", true]);
  });
  test("trocar para atendido remove a ação; para não atendido cria", () => {
    const [i] = montarAuditoria([lido({ resultado: "NC" })], { hoje });
    expect(trocarResultado(i, "conforme", { hoje }).acao).toBeNull();
    expect(trocarResultado({ ...i, resultado: "conforme", acao: null }, "nao_conforme", { hoje }).acao.prazo).toBe("2026-12-18");
  });
  test("conta atendidos, não atendidos e não se aplica", () => {
    const it = montarAuditoria([lido({}), lido({ resultado: "NC" }), lido({ resultado: "N/A" }), lido({ resultado: "?" })], { hoje });
    expect(contarResultados(it)).toEqual({ total: 4, atendidos: 1, regulares: 0, naoAtendidos: 1, naoAplica: 1, semResultado: 1 });
  });
  test("não grava sem contrato, com item sem resultado, ação sem responsável ou auditoria repetida", () => {
    const it = montarAuditoria([lido({ resultado: "?" }), lido({ resultado: "NC" })], { hoje });
    const p = conferirAuditoria({ contrato: null, data: "2026-10-01", itens: it, duplicada: true });
    expect(p).toContain("Escolha o contrato / cliente auditado.");
    expect(p).toContain("Já existe auditoria desse contrato nessa data.");
    expect(p).toContain("Item 1: marque atendido, regular, não atendido ou não se aplica.");
    expect(p).toContain("Item 2: informe o responsável da ação.");
  });
  test("nota recebida em escala 10 vira %; diferença acima de 1 ponto é apontada", () => {
    expect(notaRecebidaPct(8.7, 10)).toBe(87);
    expect(notaRecebidaPct(92.5, null)).toBe(92.5);
    const it = montarAuditoria([lido({}), lido({ resultado: "NC" })], { hoje });
    const c = compararNotas(it, 80);
    expect([c.nota, c.diferenca, c.divergente]).toEqual([50, -30, true]);
  });
  test("auditoria repetida = mesmo contrato e mesma data", () => {
    expect(auditoriaDuplicada([{ contract_id: "c1", data: "2026-10-01" }], "c1", "2026-10-01")).toBe(true);
    expect(auditoriaDuplicada([{ contract_id: "c1", data: "2026-10-01" }], "c1", "2026-10-02")).toBe(false);
  });
});

describe("fechamento das ações e nota atualizada", () => {
  test("ação só fecha com tratativa e pelo menos uma evidência", () => {
    expect(faltaParaConcluir({ tratativa: "" }, 0)).toHaveLength(2);
    expect(faltaParaConcluir({ tratativa: "Extintor recarregado" }, 0)).toEqual(["anexe pelo menos uma evidência"]);
    expect(faltaParaConcluir({ tratativa: "Extintor recarregado" }, 1)).toEqual([]);
  });
  test("nota atualizada: não atendido com ação concluída conta como atendido", () => {
    const resp = [
      { id: "r1", resultado: "conforme", peso: 1, obrigatorio: false },
      { id: "r2", resultado: "nao_conforme", peso: 1, obrigatorio: true },
      { id: "r3", resultado: "nao_conforme", peso: 2, obrigatorio: false },
      { id: "r4", resultado: "na", peso: 1, obrigatorio: false },
    ];
    const antes = notaAtualizada(resp, []);
    expect([antes.nota, antes.resultado, antes.corrigidos]).toEqual([25, "reprovado", 0]);
    const parcial = notaAtualizada(resp, [{ resposta_id: "r2", status: "concluida" }, { resposta_id: "r3", status: "em_andamento" }]);
    expect([parcial.nota, parcial.corrigidos]).toEqual([50, 1]);
    const final = notaAtualizada(resp, [{ resposta_id: "r2", status: "concluida" }, { resposta_id: "r3", status: "concluida" }]);
    expect([final.nota, final.resultado, final.corrigidos]).toEqual([100, "aprovado", 2]);
  });
  test("andamento do plano: concluídas, abertas e atrasadas", () => {
    const a = andamentoPlano([{ status: "concluida", prazo: "2026-11-01" }, { status: "aberta", prazo: "2026-11-10" }, { status: "aberta", prazo: "2026-12-10" }], hoje);
    expect(a).toEqual({ total: 3, concluidas: 1, abertas: 2, atrasadas: 1, completo: false });
  });
});

describe("contrato do cliente auditado", () => {
  const { sugerirContrato } = require("./sgg-auditoria");
  const cs = [{ id: "a", contratada: "ARTEMYN RIO CAPIM CAULIM LTDA", cnpj: "16.532.798/0001-52" }, { id: "b", contratada: "HYDRO ALUNORTE", cnpj: "05.848.387/0001-04" }];
  test("pela raiz do CNPJ (filial usa o contrato da matriz)", () => expect(sugerirContrato(cs, null, "16532798000270")).toBe("a"));
  test("pelo nome lido no relatório", () => expect(sugerirContrato(cs, "Artemyn", null)).toBe("a"));
  test("sem correspondência não escolhe", () => expect(sugerirContrato(cs, "Vale", null)).toBeNull());
});
