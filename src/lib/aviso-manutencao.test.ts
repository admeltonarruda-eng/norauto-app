import { describe, it, expect } from "vitest";
import { deveAvisar, primeiroEmail } from "./aviso-manutencao";
describe("aviso de manutenção ao cliente", () => {
  it("avisa ao ficar próxima e depois ao vencer", () => { expect(deveAvisar("proximo", null)).toBe("proximo"); expect(deveAvisar("vencido", "proximo")).toBe("vencido"); });
  it("não repete a mesma situação", () => { expect(deveAvisar("proximo", "proximo")).toBeNull(); expect(deveAvisar("vencido", "vencido")).toBeNull(); expect(deveAvisar("proximo", "vencido")).toBeNull(); });
  it("em dia não avisa", () => expect(deveAvisar("em_dia", null)).toBeNull());
  it("usa o primeiro e-mail válido do contrato", () => expect(primeiroEmail(["", "x", " Frota@Cli.com "])).toBe("frota@cli.com"));
});
