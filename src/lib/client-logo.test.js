import { describe, expect, test } from "bun:test";
import { cnpjRaiz, encaixarLogo, iniciaisCliente } from "./client-logo-rules";

describe("logo do cliente", () => {
  test("matriz e filial do mesmo cliente usam a mesma logo", () => {
    expect(cnpjRaiz("02.650.833/0001-23")).toBe("02650833");
    expect(cnpjRaiz("02.650.833/0004-76")).toBe("02650833");
  });
  test("CNPJ ausente ou incompleto não acha logo", () => {
    expect(cnpjRaiz(null)).toBeNull();
    expect(cnpjRaiz("123")).toBeNull();
  });
  test("logo larga é limitada pela largura, mantendo a proporção", () => {
    expect(encaixarLogo(900, 160, 150, 34)).toEqual({ w: 150, h: 26.67 });
  });
  test("logo alta é limitada pela altura", () => {
    expect(encaixarLogo(160, 160, 150, 34)).toEqual({ w: 34, h: 34 });
  });
  test("sem logo, mostra as iniciais do cliente", () => {
    expect(iniciaisCliente("POLO SEGURANÇA ESPECIALIZADA LTDA")).toBe("PS");
    expect(iniciaisCliente("SX PORTOS LTDA")).toBe("SP");
  });
});
