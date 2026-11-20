import { test, expect } from "vitest";
import { nomeCurto, resolverNome } from "./nome-colaborador";
test("exibe primeiro e último nome", () => {
  expect(nomeCurto("JOAO RODRIGO DO NASCIMENTO")).toBe("Joao Nascimento");
  expect(nomeCurto("Mot/ gilvan dos santos oliveira")).toBe("Gilvan Oliveira");
  expect(nomeCurto("Carlos Silva Junior")).toBe("Carlos Silva Junior");
});
test("nome abreviado no lançamento usa o nome completo do RH", () => {
  const rh = [{ id: "1", nome: "Joao Rodrigo do Nascimento", ativo: true }, { id: "2", nome: "Hingrid Souza Neves", ativo: true }];
  const r = resolverNome("joao nascimento", rh);
  expect(r.colaboradorId).toBe("1");
  expect(r.completo).toBe("Joao Rodrigo do Nascimento");
  expect(r.curto).toBe("Joao Nascimento");
  expect(resolverNome("Fulano Qualquer", rh).colaboradorId).toBeNull();
});
