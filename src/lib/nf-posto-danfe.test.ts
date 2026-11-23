import { describe, expect, it } from "vitest";
import { lerTextoDanfe } from "./nf-posto";

describe("leitura do DANFE em PDF", () => {
  it("traz número, série, CNPJ do emitente, emissão e valor total", () => {
    const t = `DANFE Nº 000.005.421 SÉRIE 1 CHAVE DE ACESSO 1526 1105 6377 0200 0102 5500 1000 0054 2110 0000 5421
      NATUREZA DA OPERAÇÃO VENDA DE COMBUSTIVEL  DESTINATÁRIO 12.345.678/0001-95 DATA DA EMISSÃO 15/11/2026  VALOR TOTAL DA NOTA 6.043,42`;
    const l = lerTextoDanfe(t);
    expect(l.numero).toBe("000005421");
    expect(l.cnpj).toBe("05637702000102");
    expect(l.valor).toBe(6043.42);
    expect(l.emissao).toBe("2026-11-15");
    expect(l.destinatario_cnpj).toBe("12345678000195");
  });
});
