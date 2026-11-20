import { describe, it, expect } from "vitest";
import { mensagemAmigavel } from "./erro-amigavel";
describe("mensagemAmigavel", () => {
  it("esconde erro técnico do banco", () => {
    expect(mensagemAmigavel('duplicate key value violates unique constraint "x"')).toBe("Este registro já existe.");
    expect(mensagemAmigavel("new row violates row-level security policy for table \"y\"")).toBe("Você não tem permissão para esta ação.");
    expect(mensagemAmigavel("TypeError: Failed to fetch")).toBe("Sem conexão com o servidor. Confira a internet e tente de novo.");
    expect(mensagemAmigavel('relation "foo" does not exist')).toMatch(/^Não foi possível concluir/);
  });
  it("mantém mensagem de regra já escrita para o usuário", () => {
    expect(mensagemAmigavel("Motivo obrigatório para reduzir o km.")).toBe("Motivo obrigatório para reduzir o km.");
  });
});
