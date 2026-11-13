import { describe, expect, it } from "vitest";
import { contatoDoCadastro, itensParaAprender, opcoesCadastro } from "./os-cadastros";

const C = (tipo, nome, extra = {}) => ({ id: nome, tipo, nome, contato: null, ativo: true, usos: 1, ultimo_uso: null, ...extra });

describe("cadastros da O.S.", () => {
  it("aprende o nome uma vez só, ignorando maiúsculas e espaços", () => {
    const r = itensParaAprender([
      { tipo: "mecanico", nome: "  João  Silva " }, { tipo: "mecanico", nome: "joão silva" }, { tipo: "lider", nome: "João Silva" }, { tipo: "fornecedor", nome: "x" },
    ]);
    expect(r).toEqual([{ tipo: "mecanico", nome: "João Silva", contato: null }, { tipo: "lider", nome: "João Silva", contato: null }]);
  });
  it("nome excluído não volta nas sugestões, nem pela lista de colaboradores", () => {
    const lista = [C("mecanico", "Pedro", { ativo: false }), C("mecanico", "Ana", { usos: 5 }), C("mecanico", "Bruno", { usos: 9 })];
    expect(opcoesCadastro(lista, "mecanico", ["PEDRO", "Carla", "ana"]).map((o) => o.nome)).toEqual(["Bruno", "Ana", "Carla"]);
  });
  it("preenche o contato salvo do nome escolhido", () => {
    const lista = [C("fornecedor", "Oficina Central", { contato: "(91) 99999-0000" }), C("fornecedor", "Velha", { contato: "1", ativo: false })];
    expect(contatoDoCadastro(lista, "fornecedor", "oficina  central")).toBe("(91) 99999-0000");
    expect(contatoDoCadastro(lista, "fornecedor", "Velha")).toBeNull();
    expect(contatoDoCadastro(lista, "mecanico", "Oficina Central")).toBeNull();
  });
});
