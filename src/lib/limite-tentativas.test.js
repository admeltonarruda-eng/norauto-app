import { describe, it, expect } from "vitest";
import { bloqueioRestante, registrarFalha, limparTentativas } from "./limite-tentativas";
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
describe("limite de tentativas", () => {
  it("bloqueia 5 minutos na 5ª falha", () => {
    const a = mem(); const t = 1_000_000;
    for (let i = 0; i < 4; i++) registrarFalha("login", t, a);
    expect(bloqueioRestante("login", t, a)).toBe(0);
    registrarFalha("login", t, a);
    expect(bloqueioRestante("login", t, a)).toBe(5);
    expect(bloqueioRestante("login", t + 5 * 60_000, a)).toBe(0);
  });
  it("acerto zera as falhas", () => {
    const a = mem();
    for (let i = 0; i < 4; i++) registrarFalha("login", 0, a);
    limparTentativas("login", a);
    registrarFalha("login", 0, a);
    expect(bloqueioRestante("login", 0, a)).toBe(0);
  });
});
