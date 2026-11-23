import { describe, it, expect } from "vitest";
import { validarPedido, mudarQuantidade, validarDevolucao } from "./epi-solicitacao";
describe("pedido de EPI", () => {
  it("reposição exige justificativa; primeira entrega não", () => {
    const base = { colaborador_id: "c", itens: [{ item_id: "i", quantidade: 1, tamanho: "" }], justificativa: "" };
    expect(validarPedido({ ...base, motivo: "desgaste" })).toContain("Escreva a justificativa (mín. 5 letras).");
    expect(validarPedido({ ...base, motivo: "primeira" })).toEqual([]);
  });
  it("sem itens não envia", () => {
    expect(validarPedido({ colaborador_id: "c", motivo: "primeira", justificativa: "", itens: [] })).toContain("Escolha ao menos um equipamento.");
  });
  it("botões − / + somam, limitam a 50 e removem no zero", () => {
    let c = mudarQuantidade([], "i", 1);
    expect(c).toEqual([{ item_id: "i", quantidade: 1, tamanho: "" }]);
    c = mudarQuantidade(c, "i", 100); expect(c[0]!.quantidade).toBe(50);
    expect(mudarQuantidade(c, "i", -50)).toEqual([]);
  });
});
describe("devolução de EPI", () => {
  it("não aceita antes da entrega, no futuro ou já devolvida", () => {
    const e = { entregue_em: "2026-05-10", devolvido_em: null };
    expect(validarDevolucao(e, "2026-05-01", "desligamento", "2026-11-22")).toContain("A devolução não pode ser antes da entrega.");
    expect(validarDevolucao(e, "2026-12-01", "desligamento", "2026-11-22")).toContain("Data da devolução inválida.");
    expect(validarDevolucao({ ...e, devolvido_em: "2026-06-01" }, "2026-11-01", "troca", "2026-11-22")).toContain("Devolução já registrada.");
    expect(validarDevolucao(e, "2026-11-01", "desligamento", "2026-11-22")).toEqual([]);
  });
});

import { reutilizavelPorEstado, motivoComEstado } from "./epi-solicitacao";
describe("estado da devolução", () => {
  it("só bom estado volta ao estoque", () => {
    expect(reutilizavelPorEstado("bom")).toBe(true);
    for (const e of ["desgastado", "danificado", "contaminado", "incompleto", ""] as const) expect(reutilizavelPorEstado(e)).toBe(false);
  });
  it("estado vai junto do motivo", () => {
    expect(motivoComEstado(" desligamento ", "danificado")).toBe("desligamento · Estado: Danificado / quebrado");
  });
});
