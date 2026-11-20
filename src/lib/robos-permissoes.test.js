import { describe, expect, test } from "bun:test";
import { podeFazer } from "./permissoes";

// Padrões de perfil do módulo Manutenção (permissoes_perfil) que valem para a tela de robôs.
const PERFIS = {
  gerente_geral: { ver: true, editar: true, excluir: true, aprovar: true },
  gestor: { ver: true, editar: true, excluir: true, aprovar: true },
  fiscal: { ver: true, editar: true, excluir: false, aprovar: true },
  analista: { ver: true, editar: false, excluir: false, aprovar: false },
  fornecedor: { ver: false, editar: false, excluir: false, aprovar: false },
};
const perfil = (r) => [{ modulo: "manutencao", ...PERFIS[r] }];

describe("robôs físicos — quem pode cadastrar/editar", () => {
  test("admin sempre pode editar", () => expect(podeFazer(true, [], [], "manutencao", "editar")).toBe(true));
  test("gerente geral pode editar", () => expect(podeFazer(false, perfil("gerente_geral"), [], "manutencao", "editar")).toBe(true));
  test("gestor pode editar", () => expect(podeFazer(false, perfil("gestor"), [], "manutencao", "editar")).toBe(true));
  test("fiscal pode editar", () => expect(podeFazer(false, perfil("fiscal"), [], "manutencao", "editar")).toBe(true));
  test("analista só consulta", () => {
    expect(podeFazer(false, perfil("analista"), [], "manutencao", "ver")).toBe(true);
    expect(podeFazer(false, perfil("analista"), [], "manutencao", "editar")).toBe(false);
  });
  test("fornecedor não vê nem edita", () => {
    expect(podeFazer(false, perfil("fornecedor"), [], "manutencao", "ver")).toBe(false);
    expect(podeFazer(false, perfil("fornecedor"), [], "manutencao", "editar")).toBe(false);
  });
  test("exceção do usuário que bloqueia vence o perfil", () =>
    expect(podeFazer(false, perfil("gestor"), [{ modulo: "manutencao", ver: null, editar: false, excluir: null, aprovar: null }], "manutencao", "editar")).toBe(false));
  test("exceção do usuário que libera vence o perfil", () =>
    expect(podeFazer(false, perfil("analista"), [{ modulo: "manutencao", ver: null, editar: true, excluir: null, aprovar: null }], "manutencao", "editar")).toBe(true));
});
