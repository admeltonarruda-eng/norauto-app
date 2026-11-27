import { describe, it, expect } from "vitest";
import { podeFazer, moduloDoCaminho } from "./permissoes";

const perfil = [{ modulo: "pneus", ver: true, editar: true, excluir: false, aprovar: false }];

describe("permissões", () => {
  it("Portal da Oficina tem permissão própria, sem conceder acesso à manutenção", () => {
    const executor = [{ modulo: "oficina", ver: true, editar: true, aprovar: false, excluir: false }];
    expect(moduloDoCaminho("/oficina")).toBe("oficina");
    expect(podeFazer(false, executor, [], "oficina", "editar")).toBe(true);
    expect(podeFazer(false, executor, [], "oficina", "aprovar")).toBe(false);
    expect(podeFazer(false, executor, [], "manutencao", "ver")).toBe(false);
  });
  it("admin pode tudo", () => expect(podeFazer(true, [], [], "pneus", "excluir")).toBe(true));
  it("perfil libera", () => expect(podeFazer(false, perfil, [], "pneus", "editar")).toBe(true));
  it("exceção do usuário bloqueia mesmo com perfil", () =>
    expect(podeFazer(false, perfil, [{ modulo: "pneus", ver: null, editar: false, excluir: null, aprovar: null }], "pneus", "editar")).toBe(false));
  it("exceção do usuário libera além do perfil", () =>
    expect(podeFazer(false, perfil, [{ modulo: "pneus", ver: null, editar: null, excluir: true, aprovar: null }], "pneus", "excluir")).toBe(true));
  it("exceção nula segue o perfil", () =>
    expect(podeFazer(false, perfil, [{ modulo: "pneus", ver: null, editar: null, excluir: null, aprovar: null }], "pneus", "excluir")).toBe(false));
  it("caminho mais específico", () => {
    expect(moduloDoCaminho("/medicoes/emails")).toBe("medicoes_emails");
    expect(moduloDoCaminho("/medicoes/processo")).toBe("medicoes");
    expect(moduloDoCaminho("/painel-manutencao")).toBe("manutencao");
    expect(moduloDoCaminho("/custos-manutencao")).toBe("manutencao");
    expect(moduloDoCaminho("/receita")).toBe("dashboard");
  });
  it("Controladoria usa permissões próprias em cada um dos três módulos", () => {
    expect(moduloDoCaminho("/controladoria/mobilizacao")).toBe("controladoria_mobilizacao");
    expect(moduloDoCaminho("/controladoria/mensal")).toBe("controladoria_mensal");
    expect(moduloDoCaminho("/controladoria/dre")).toBe("controladoria_dre");
    expect(podeFazer(false, [{ modulo: "financeiro", ver: true }], [], "controladoria_dre", "ver")).toBe(false);
  });
  it("Modo Furacão, simulador e aging herdam a permissão existente do Financeiro", () => {
    for (const caminho of ["/financeiro/modo-furacao", "/financeiro/simulador", "/financeiro/inadimplencia"]) {
      const modulo = moduloDoCaminho(caminho);
      expect(modulo).toBe("financeiro");
      expect(podeFazer(false, [], [], modulo, "ver")).toBe(false);
      expect(podeFazer(false, [{ modulo: "financeiro", ver: true, editar: false }], [], modulo, "ver")).toBe(true);
      expect(podeFazer(false, [{ modulo: "financeiro", ver: true, editar: false }], [], modulo, "editar")).toBe(false);
    }
  });
});
