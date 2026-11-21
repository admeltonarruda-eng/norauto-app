import { describe, expect, test } from "bun:test";
import { canonico, montarConteudoBm } from "./bm-padrao";

const base = {
  padrao: { id: "p1", versao: "1.0", layout: {} },
  filial: { razao_social: "NORAUTO LOCAÇÃO LTDA", nome: "Matriz", cnpj: "83.368.837/0001-15" }, empresaNorauto: null,
  contrato: { numero_contrato: "CTR007.2026", cod_sap: null, contratada: "QUANT BRASIL SERVICOS LTDA", cnpj: "54.474.245/0001-80", valor_contratual: 10000 },
  medicao: { competencia: "NOV/2026", periodo_inicio: "2026-10-16", periodo_fim: "2026-11-15", valor_bruto: 3300, valor_glosa: 0, valor_glosa_sla: 0, valor_liquido: 3300 },
  itens: [], anteriores: [{ valor_liquido: 2310 }, { valor_liquido: 2310 }, { valor_liquido: 2310 }], geradoEm: "2026-11-21T12:00:00Z",
};

describe("padrão de BM", () => {
  test("emitente é a Norauto e tomador é o cliente, cada um com seu CNPJ", () => {
    const c = montarConteudoBm(base);
    expect(c.emitente.cnpj).toBe("83.368.837/0001-15");
    expect(c.tomador.cnpj).toBe("54.474.245/0001-80");
  });
  test("nº do BM segue as medições anteriores e saldo = contrato − realizado", () => {
    const c = montarConteudoBm(base);
    expect(c.bmNumero).toBe("04");
    expect(c.valores.realizado).toBe(10230);
    expect(c.valores.saldo).toBe(-230);
  });
  test("JSON canônico não depende da ordem das chaves", () => expect(canonico({ b: 1, a: 2 })).toBe(canonico({ a: 2, b: 1 })));
});
test("nº do BM conta também os meses ainda em rascunho (BMs 01–03 aguardando)", () => {
  expect(montarConteudoBm({ ...base, anteriores: [], bmsAnteriores: 3 }).bmNumero).toBe("04");
});
