import { describe, it, expect } from "vitest";
import { versaoDoItem } from "./qqp-versoes";
describe("versão do item QQP", () => {
  it("10 e 20 são do contrato original", () => { expect(versaoDoItem("20")).toEqual({ tipo: "original", aditivo: null }); });
  it("10.10 é do 1º aditivo e 30.20 do 3º", () => { expect(versaoDoItem("10.10").aditivo).toBe(1); expect(versaoDoItem("30.20").aditivo).toBe(3); });
  it("código fora do padrão é sinalizado", () => { expect(versaoDoItem("1").tipo).toBe("fora_padrao"); });
});
