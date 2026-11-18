import { describe, expect, it } from "vitest";
import { duplicidadesDaCarteira, duplicidadesDaImportacao } from "./financiamento-duplicidades";

const contrato = (o = {}) => ({ id: "c1", numero: "100", credorCodigo: "TOYOTA", empresa: "NRT", valorFinanciado: 200000, dataLiberacao: "2026-03-10", ativos: [{ chassi: "9BRBD3HE0R0000001", placa: "ABC1D23" }], ...o });
const base = (o = {}) => ({ impId: "i9", hash: "h9", tipo: "contrato", credor: "Toyota", numero: "200", periodoRef: null, valorFinanciado: 150000, dataLiberacao: "2026-05-01", contratoExistenteId: null, ativos: [], parcelas: [], contratos: [contrato()], importacoes: [], ...o });

describe("duplicidades da importação", () => {
  it("arquivo idêntico já enviado bloqueia", () => {
    const r = duplicidadesDaImportacao(base({ importacoes: [{ id: "i1", arquivo_nome: "TOYOTA_3130916.pdf", status: "confirmado", tipo: "contrato", credor_codigo: "TOYOTA", contrato_numero: "200", periodo_ref: null, hash: "h9" }] }));
    expect(r[0]).toMatchObject({ nivel: "bloqueio", tipo: "arquivo" });
  });
  it("mesmo documento (banco + nº + tipo + período) já confirmado bloqueia; só lido avisa", () => {
    const imp = (status) => ({ id: "i1", arquivo_nome: "x.pdf", status, tipo: "contrato", credor_codigo: "TOYOTA", contrato_numero: "200", periodo_ref: null, hash: "outro" });
    expect(duplicidadesDaImportacao(base({ importacoes: [imp("confirmado")] }))[0].nivel).toBe("bloqueio");
    expect(duplicidadesDaImportacao(base({ importacoes: [imp("lido")] }))[0].nivel).toBe("atencao");
  });
  it("chassi já financiado em outro contrato avisa com o número do contrato", () => {
    const r = duplicidadesDaImportacao(base({ ativos: [{ chassi: "9brbd3he0r0000001", placa: null }] }));
    expect(r).toHaveLength(1);
    expect(r[0].motivo).toContain("100 (NRT)");
  });
  it("mesmo banco, mesmo valor e liberação próxima com outro número avisa", () => {
    const r = duplicidadesDaImportacao(base({ valorFinanciado: 200000, dataLiberacao: "2026-03-12" }));
    expect(r.map((d) => d.tipo)).toEqual(["contrato"]);
  });
  it("parcela lida duas vezes bloqueia", () => {
    const p = { numero: 3, vencimento: "2026-06-10", principal: 1000, total: 1500 };
    expect(duplicidadesDaImportacao(base({ parcelas: [p, { ...p }] })).some((d) => d.nivel === "bloqueio" && d.tipo === "parcela")).toBe(true);
  });
  it("documento novo sem nada repetido não acusa nada", () => {
    expect(duplicidadesDaImportacao(base())).toEqual([]);
  });
});

describe("duplicidades da carteira", () => {
  it("acusa o mesmo chassi em contratos da NRT e da LOG", () => {
    const r = duplicidadesDaCarteira([contrato(), contrato({ id: "c2", numero: "300", empresa: "LOG", credorCodigo: "CNH", valorFinanciado: 1 })], []);
    expect(r).toHaveLength(1);
    expect(r[0].motivo).toContain("100 (NRT) e 300 (LOG)");
  });
});
