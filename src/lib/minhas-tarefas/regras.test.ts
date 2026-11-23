import { describe, expect, it } from "vitest";
import { avaliacoesPendentes, etapasMedicaoDaPessoa } from "./regras";

describe("Minhas tarefas", () => {
  it("fiscal age na validação fiscal, não na aprovação do gestor", () => {
    expect(etapasMedicaoDaPessoa(["fiscal"])).toEqual(["enviado_fornecedor", "em_validacao_fiscal"]);
  });
  it("gestor age só na aprovação", () => {
    expect(etapasMedicaoDaPessoa(["gestor"])).toEqual(["aprovacao_gestor"]);
  });
  it("conferência de preço já decidida sai da lista", () => {
    expect(avaliacoesPendentes([{ id: "a" }, { id: "b" }], ["a"]).map((x) => x.id)).toEqual(["b"]);
  });
});
