import { describe, expect, test } from "bun:test";
import { alternarAcao, compararNotas, escolherMetodo, lerResultado, montarAuditoria, trocarResultado } from "./sgg-auditoria";
import { notaAtualizada, notaAuditoria } from "./sgg-requisitos";

const hoje = "2026-11-18";
const lido = (o) => ({ categoria: "Segurança", pergunta: "Item", resultado: "B", peso: null, obrigatorio: null, referencia: null, observacao: null, acao_corretiva: null, responsavel: null, prazo: null, prioridade: null, ...o });
const r = (categoria, resultado) => ({ categoria, resultado, peso: 1, obrigatorio: false });

// Auditoria Artemyn 30/10/2026: Segurança 11 Bom + 5 Regular (6 NA), Saúde 4 Bom (1 NA), Meio ambiente 8 Bom + 5 Regular + 3 Ruim (2 NA).
const artemyn = [
  ...Array(11).fill(r("Segurança", "conforme")), ...Array(5).fill(r("Segurança", "parcial")), ...Array(6).fill(r("Segurança", "na")),
  ...Array(4).fill(r("Saúde", "conforme")), r("Saúde", "na"),
  ...Array(8).fill(r("Meio ambiente", "conforme")), ...Array(5).fill(r("Meio ambiente", "parcial")), ...Array(3).fill(r("Meio ambiente", "nao_conforme")), ...Array(2).fill(r("Meio ambiente", "na")),
];

describe("régua Bom / Regular / Ruim", () => {
  test("lê B como atendido, RE como regular e R como não atendido", () => {
    expect(["B", "Bom", "RE", "Regular", "Parcialmente atendido", "R", "Ruim"].map(lerResultado))
      .toEqual(["conforme", "conforme", "parcial", "parcial", "parcial", "nao_conforme", "nao_conforme"]);
  });
  test("Regular vale 70% do item", () => {
    expect(notaAuditoria([r("A", "conforme"), r("A", "parcial")]).nota).toBe(85);
  });
  test("média das seções reproduz a Artemyn: 90,6 · 100 · 71,9 → 87,5", () => {
    const n = notaAuditoria(artemyn, "secoes");
    expect(n.secoes.map((s) => s.nota)).toEqual([90.6, 100, 71.9]);
    expect(n.nota).toBe(87.5);
    expect(notaAuditoria(artemyn, "itens").nota).toBe(83.3);
  });
  test("com nota recebida 88 o sistema escolhe a média das seções", () => {
    const itens = artemyn.map((x) => ({ ...x, pergunta: "p", resultadoDuvida: false, referencia: null, observacao: null, acao: null }));
    expect(escolherMetodo(itens, 88)).toBe("secoes");
    expect(compararNotas(itens, 88, "secoes").divergente).toBe(false);
  });
});

describe("ações dos itens regulares", () => {
  test("regular sem ação no relatório fica sem ação; com prazo/responsável do quadro abre ação", () => {
    const [a, b] = montarAuditoria([
      lido({ resultado: "RE" }),
      lido({ resultado: "RE", prazo: "18/12/2026", responsavel: "Elton Arruda", codigo_acao: "ACT-0006024", situacao_acao: "Em andamento" }),
    ], { hoje });
    expect(a.acao).toBeNull();
    expect([b.acao.prazo, b.acao.responsavel, b.acao.codigo, b.acao.emAndamento]).toEqual(["2026-12-18", "Elton Arruda", "ACT-0006024", true]);
  });
  test("não atendido sempre tem ação; regular pode abrir e retirar", () => {
    const [x] = montarAuditoria([lido({ resultado: "RE" })], { hoje });
    const aberto = alternarAcao(x, { hoje });
    expect(aberto.acao).not.toBeNull();
    expect(alternarAcao(aberto, { hoje }).acao).toBeNull();
    expect(trocarResultado(x, "nao_conforme", { hoje }).acao).not.toBeNull();
  });
  test("nota atualizada: regular com ação concluída passa a contar como atendido", () => {
    const resp = [{ id: "1", ...r("A", "parcial") }, { id: "2", ...r("A", "conforme") }];
    expect(notaAtualizada(resp, [], "secoes").nota).toBe(85);
    const n = notaAtualizada(resp, [{ resposta_id: "1", status: "concluida" }], "secoes");
    expect([n.nota, n.corrigidos]).toEqual([100, 1]);
  });
});

describe("contrato do cliente na auditoria", () => {
  test("nome da Norauto (empresa auditada) não escolhe contrato", async () => {
    const { sugerirContrato } = await import("./sgg-auditoria");
    const cs = [{ id: "a", contratada: "ARTEMYN RIO CAPIM CAULIM LTDA", cnpj: "16.532.798/0001-52" }, { id: "b", contratada: "NORAUTO RENT A CAR LTDA (interno)", cnpj: null }];
    expect(sugerirContrato(cs, "NORAUTO RENT A CAR LTDA", null)).toBeNull();
    expect(sugerirContrato(cs, "Artemyn", null)).toBe("a");
  });
});
