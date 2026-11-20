import { describe, it, expect } from "vitest";
import { traduzirStatus, ESTADOS } from "./status-taxonomia";

describe("taxonomia de status", () => {
  it("rodando tem o mesmo rótulo nos robôs e na sincronização", () => {
    expect(traduzirStatus("robo", "rodando").rotulo).toBe("Em execução");
    expect(traduzirStatus("sincronizacao", "rodando").rotulo).toBe("Em execução");
  });
  it("Em dia tem o mesmo tom em robôs-documentos-treinamentos-planos", () => {
    expect(traduzirStatus("documento", "ok").tom).toBe("sucesso");
    expect(traduzirStatus("treinamento", "em_dia").tom).toBe("sucesso");
    expect(traduzirStatus("plano_manutencao", "em_dia").tom).toBe("sucesso");
  });
  it("O.S. aberta e filtro abertas mostram Aberto", () => {
    expect(traduzirStatus("os", "aberta").rotulo).toBe("Aberto");
    expect(traduzirStatus("os", "abertas").rotulo).toBe("Aberto");
  });
  it("valor histórico desconhecido nunca some", () => {
    expect(traduzirStatus("os", "em_garantia").rotulo).toBe("Em garantia");
    expect(traduzirStatus("os", null).rotulo).toBe("—");
  });
  it("cada rótulo oficial tem um único tom", () => {
    const tom = {};
    for (const e of Object.values(ESTADOS)) { if (tom[e.rotulo]) expect(tom[e.rotulo]).toBe(e.tom); tom[e.rotulo] = e.tom; }
  });
});

test("medição rejeitada aparece como Reprovado, igual às demais aprovações", () => {
  expect(traduzirStatus("medicao", "rejeitado").rotulo).toBe("Reprovado");
  expect(traduzirStatus("medicao", "aprovacao_gestor").rotulo).toBe("Aguardando aprovação");
  expect(traduzirStatus("parcela", "vencida").tom).toBe(traduzirStatus("documento", "vencido").tom);
});
