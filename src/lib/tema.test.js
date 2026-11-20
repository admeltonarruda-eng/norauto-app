import { describe, expect, it } from "vitest";
import { temaEfetivo } from "./tema";
describe("temaEfetivo", () => {
  it("sistema segue o SO", () => { expect(temaEfetivo("sistema", true)).toBe("escuro"); expect(temaEfetivo("sistema", false)).toBe("claro"); });
  it("escolha do usuário vence o SO", () => { expect(temaEfetivo("claro", true)).toBe("claro"); expect(temaEfetivo("escuro", false)).toBe("escuro"); });
});
