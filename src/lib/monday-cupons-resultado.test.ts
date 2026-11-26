import { describe, expect, it, vi } from "vitest";
import { conferirEtapaCupons } from "./monday-cupons-resultado";

describe("resultado da etapa de cupons Monday", () => {
  const base: { status: "ok" | "parcial" | "erro" | "ignorado"; inseridos: number; erro?: string } = { status: "ok", inseridos: 7 };
  it("marca parcial e persiste quando a etapa lança erro, preservando os contadores", async () => {
    const registrar = vi.fn();
    const r = await conferirEtapaCupons(base, async () => { throw new Error("falha externa"); }, registrar);
    expect(r.status).toBe("parcial");
    expect(r.inseridos).toBe(7);
    expect(registrar).toHaveBeenCalledWith(r);
  });
  it("também registra as falhas retornadas sem exceção", async () => {
    const registrar = vi.fn();
    const r = await conferirEtapaCupons(base, async () => ({ falhas: 2 }), registrar);
    expect(r.status).toBe("parcial");
    expect(r.erro).toContain("2 falha(s)");
    expect(registrar).toHaveBeenCalledOnce();
  });
  it("preserva o erro principal e sua mensagem", async () => {
    const r = await conferirEtapaCupons({ status: "erro", erro: "Falha principal" }, async () => ({ falhas: 1 }), vi.fn());
    expect(r.status).toBe("erro");
    expect(r.erro).toContain("Falha principal");
  });
  it("não grava quando não há falhas", async () => {
    const registrar = vi.fn();
    expect(await conferirEtapaCupons(base, async () => ({ falhas: 0 }), registrar)).toBe(base);
    expect(registrar).not.toHaveBeenCalled();
  });
  it("não sobrescreve uma rodada ignorada por trava ocupada", async () => {
    const registrar = vi.fn();
    const r = await conferirEtapaCupons({ status: "ignorado" }, async () => ({ falhas: 1 }), registrar);
    expect(r.status).toBe("ignorado");
    expect(registrar).not.toHaveBeenCalled();
  });
  it("propaga falha de persistência, sem reportar registro bem-sucedido", async () => {
    await expect(conferirEtapaCupons(base, async () => ({ falhas: 1 }), async () => { throw new Error("gravação falhou"); })).rejects.toThrow("gravação falhou");
  });
});