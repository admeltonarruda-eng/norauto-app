import { describe, expect, test } from "bun:test";
import { checklistNovo, compararChecklists, documentosFaltando, laudoDaPeca, pendenciasCorretiva, situacaoPecas, validarChecklist } from "./os-corretiva";

const ck = (momento, mudar = {}, km = 50000) => ({ momento, km, combustivel: "1/2", responsavel: "João", itens: checklistNovo().map((i) => (mudar[i.codigo] ? { ...i, ...mudar[i.codigo] } : i)) });
const peca = { id: "p1", tipo: "peca", descricao: "Para-choque dianteiro" };
const servico = { id: "s1", tipo: "servico", descricao: "Funilaria" };
const laudoOk = { compra_item_id: "p1", peca: "Para-choque dianteiro", avaria: "Trincado na colisão", causa: "acidente", decisao: "troca", justificativa: "Trinca estrutural, reparo não garante fixação" };
const fotos = [{ compra_item_id: "p1", momento: "antes" }, { compra_item_id: "p1", momento: "depois" }];

describe("sinistro: documentos mínimos", () => {
  test("sinistro exige B.O., fotos da avaria, CNH do condutor e CRLV", () => {
    expect(documentosFaltando(true, []).map((d) => d.tipo)).toEqual(["bo", "fotos_avaria", "cnh_condutor", "crlv"]);
    expect(documentosFaltando(true, [{ tipo: "bo" }, { tipo: "fotos_avaria" }, { tipo: "cnh_condutor" }, { tipo: "crlv" }])).toEqual([]);
  });
  test("corretiva sem sinistro não exige documentos", () => {
    expect(documentosFaltando(false, [])).toEqual([]);
  });
});

describe("checklist de entrada e saída", () => {
  test("avaria precisa de descrição; saída não pode ter km menor que a entrada", () => {
    expect(validarChecklist(ck("entrada", { E01: { estado: "avaria" } }))).toEqual(["Descreva a avaria em: Lataria e pintura."]);
    expect(validarChecklist(ck("saida", {}, 49000), ck("entrada"))[0]).toContain("menor que o de entrada");
    expect(validarChecklist(ck("entrada"))).toEqual([]);
  });
  test("compara entrada × saída: corrigido, mantido e avaria nova", () => {
    const e = ck("entrada", { E01: { estado: "avaria", obs: "amassado" }, E02: { estado: "avaria", obs: "solto" } });
    const s = ck("saida", { E02: { estado: "avaria", obs: "solto" }, E04: { estado: "avaria", obs: "lanterna quebrada" } });
    const r = Object.fromEntries(compararChecklists(e, s).map((x) => [x.codigo, x.resultado]));
    expect(r).toMatchObject({ E01: "corrigido", E02: "mantida", E04: "nova_avaria", E05: "ok" });
  });
});

describe("relatório técnico de avarias", () => {
  test("cada peça trocada precisa de justificativa e fotos de antes e depois; serviços ficam de fora", () => {
    expect(situacaoPecas([peca, servico], [laudoOk], fotos)).toEqual([expect.objectContaining({ id: "p1", completa: true })]);
    expect(situacaoPecas([peca], [laudoOk], fotos.slice(0, 1))[0].completa).toBe(false);
    expect(situacaoPecas([peca], [{ ...laudoOk, justificativa: "trocar" }], fotos)[0].completa).toBe(false);
  });
  test("laudo continua valendo quando a ordem de compra é refeita (mesma descrição)", () => {
    expect(laudoDaPeca({ id: "novo", tipo: "peca", descricao: "PARA-CHOQUE DIANTEIRO" }, [{ ...laudoOk, compra_item_id: null }])).toBeTruthy();
  });
});

describe("pendências para concluir a corretiva", () => {
  const base = { sinistro: true, sinistro_bo: "", documentos: [], entrada: null, saida: null, itens: [peca], laudos: [], fotos: [] };
  test("lista tudo o que falta", () => {
    const p = pendenciasCorretiva(base);
    expect(p[0]).toBe("Checklist de entrada do veículo.");
    expect(p).toContain("Número do boletim de ocorrência.");
    expect(p).toContain("Documento: Boletim de ocorrência (B.O.).");
    expect(p).toContain("Para-choque dianteiro: justificativa técnica, foto do antes, foto do depois.");
    expect(p.at(-1)).toBe("Checklist de saída do veículo.");
  });
  test("completa não tem pendência", () => {
    expect(pendenciasCorretiva({ ...base, sinistro_bo: "123/2026", documentos: ["bo", "fotos_avaria", "cnh_condutor", "crlv"].map((tipo) => ({ tipo })),
      entrada: ck("entrada"), saida: ck("saida", {}, 50100), laudos: [laudoOk], fotos })).toEqual([]);
  });
});
