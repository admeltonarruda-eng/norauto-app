import { describe, expect, it } from "vitest";
import { sugerirCadastro } from "./folha-vinculo-cadastro";
const cads = [
  { id: "1", nome: "JOÃO DE ASSUNÇÃO SILVA", matricula: "45", empresa: "NRT", ativo: true },
  { id: "2", nome: "João Pedro Souza", matricula: "9", empresa: "NRT", ativo: true },
];
describe("sugestão de cadastro para a folha", () => {
  it("nome igual sem acento vem primeiro e forte", () => {
    const [s] = sugerirCadastro({ nome: "Joao de Assuncao Silva", matricula: "45", empresa: "NRT" }, cads);
    expect(s?.c.id).toBe("1"); expect(s?.forte).toBe(true);
  });
  it("só o primeiro nome igual não sugere", () => {
    expect(sugerirCadastro({ nome: "João Carlos Lima", matricula: "1", empresa: "NRT" }, cads)).toHaveLength(0);
  });
});
