import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { lerExtratoItauFiname } from "./financiamento-leitura";
import { montarConfirmacao, valoresDe, cronogramaDoContrato, periodicidadeEncargo, dicasDoLayout, sugerirContrato } from "./financiamento-importacao";

const linhas = (n) => JSON.parse(fs.readFileSync(`src/lib/__fixtures__/financiamento/itau_extrato_${n}.json`, "utf8"));

describe("confirmação de importação", () => {
  it("extrato sem contrato prévio entra com pendência de bem e cronograma do banco", () => {
    const leitura = lerExtratoItauFiname(linhas("401887274"));
    const r = montarConfirmacao({ leitura, revisado: valoresDe(leitura.campos), ativos: [], garantias: [], existente: null });
    expect(r.parcelas).toHaveLength(56);
    expect(r.parcelas.every((p) => p.fonte === "extrato" && p.conciliacao === "pendente")).toBe(true);
    expect(r.ativoCompleto).toBe(false);
    expect(r.divergencias.map((d) => d.tipo)).toContain("sem_ativo");
    expect(r.payload.empresa).toBe("LOG");
    expect(r.payload.contrato.valor_financiado).toBe(1380000);
    expect(r.correcoes).toEqual([]);
  });

  it("parcela paga 0,87% acima do devido fica conciliada com ajuste (tolerância 2%)", () => {
    const leitura = lerExtratoItauFiname(linhas("401676671"));
    const r = montarConfirmacao({ leitura, revisado: valoresDe(leitura.campos), ativos: [], garantias: [], existente: null });
    const p1 = r.parcelas.find((p) => p.numero === 1);
    expect(p1.valor_liquidado).toBe(140180.72);
    expect(p1.conciliacao).toBe("ajuste");
  });

  it("a mesma diferença vira divergente com tolerância de 0,5%", () => {
    const leitura = lerExtratoItauFiname(linhas("401676671"));
    const r = montarConfirmacao({ leitura, revisado: valoresDe(leitura.campos), ativos: [], garantias: [], existente: null, tol: { valor: 1, pctAjuste: 0.005, dias: 3, arredondamento: 0.05 } });
    expect(r.parcelas.find((p) => p.numero === 1).conciliacao).toBe("divergente");
    expect(r.divergencias.some((d) => d.tipo === "valor_pago" && d.parcela === 1)).toBe(true);
  });

  it("registra cada campo corrigido na revisão (valor lido × corrigido)", () => {
    const leitura = lerExtratoItauFiname(linhas("401887274"));
    const revisado = { ...valoresDe(leitura.campos), numero: "401887274-A" };
    const r = montarConfirmacao({ leitura, revisado, ativos: [], garantias: [], existente: null });
    expect(r.correcoes).toEqual([{ campo: "numero", valor_lido: "401887274", valor_corrigido: "401887274-A" }]);
  });

  it("bem com NF, chassi e placa tira a pendência", () => {
    const leitura = lerExtratoItauFiname(linhas("401887274"));
    const ativo = { tipo: null, descricao: "Carroceria Mascarello Roma rodoviário", marca: null, modelo: null, ano_fabricacao: null, ano_modelo: null, chassi: "9BVXXX", placa: "ABC1D23", renavam: null, nota_fiscal: "123", valor_unitario: 460000, carroceria: null };
    const r = montarConfirmacao({ leitura, revisado: valoresDe(leitura.campos), ativos: [ativo], garantias: [], existente: null });
    expect(r.ativoCompleto).toBe(true);
    expect(r.payload.ativos[0].tipo).toBe("onibus");
    expect(r.divergencias.map((d) => d.tipo)).not.toContain("sem_ativo");
  });

  it("contrato sem extrato gera cronograma SAC que fecha em zero", () => {
    const ext = lerExtratoItauFiname(linhas("401887274"));
    const v = { ...valoresDe(ext.campos), programa: "BNDES/FINAME", sistema: "SAC", amortizacao_meses: 54 };
    const cron = cronogramaDoContrato(v, { agenteAa: 0.017, repasseAa: 0.1439 }, periodicidadeEncargo(ext.parcelas, "FINAME"));
    expect(cron).toHaveLength(56);
    expect(cron.filter((p) => p.principal === 0)).toHaveLength(2);
    expect(Math.round(cron.reduce((s, p) => s + p.principal, 0) * 100) / 100).toBe(1380000);
    expect(cron.at(-1).saldo_apos).toBe(0);
    expect(cron.every((p) => p.fonte === "calculado")).toBe(true);
  });

  it("FINAME: encargos da carência são trimestrais", () => {
    const ext = lerExtratoItauFiname(linhas("401887274"));
    expect(periodicidadeEncargo(ext.parcelas, "FINAME")).toBe(3);
    expect(periodicidadeEncargo([], "Próprio")).toBe(1);
  });

  it("dicas do layout apontam os campos mais corrigidos do banco", () => {
    const d = dicasDoLayout({ confirmacoes: 4, corrigidos: { taxa_agente_aa: 3, numero: 1 } });
    expect(d[0]).toContain("Taxa do agente");
    expect(d).toHaveLength(2);
  });
});

describe("vínculo com contrato já cadastrado", () => {
  const cadastrados = [{ id: "c887", numero: "401887274", credorCodigo: "ITAU", valorFinanciado: 1380000, vencimentoFinal: "2031-02-17", dataLiberacao: "2026-01-21" }];
  it("CCB com nº BNDES 44018872745 é ligada à operação Itaú 401887274 (mesmo banco, valor e vencimento)", () => {
    const s = sugerirContrato({ credor: "Itaú Unibanco", numero: "44018872745", valor_financiado: 1380000, vencimento_final: "2031-02-15", data_emissao: "2026-01-16", data_liberacao: null }, cadastrados);
    expect(s?.numero).toBe("401887274");
  });
  it("não sugere quando o valor financiado é diferente", () => {
    expect(sugerirContrato({ credor: "Itaú", numero: "X", valor_financiado: 1400000, vencimento_final: "2031-02-15", data_emissao: "2026-01-16", data_liberacao: null }, cadastrados)).toBeNull();
  });
  it("não sugere banco diferente", () => {
    expect(sugerirContrato({ credor: "Bradesco", numero: "X", valor_financiado: 1380000, vencimento_final: "2031-02-15", data_emissao: "2026-01-16", data_liberacao: null }, cadastrados)).toBeNull();
  });
});

describe("tabela de parcelas incompleta", () => {
  it("avisa quando as parcelas lidas terminam antes do vencimento final", () => {
    const leitura = lerExtratoItauFiname(linhas("401887274"));
    const curta = { ...leitura, parcelas: leitura.parcelas.slice(0, 16) };
    const r = montarConfirmacao({ leitura: curta, revisado: valoresDe(leitura.campos), ativos: [], garantias: [], existente: null });
    expect(r.avisos.some((a) => a.includes("faltam parcelas"))).toBe(true);
    expect(r.divergencias.map((d) => d.tipo)).toContain("saldo_residual");
  });
});

import { normalizarParcelas } from "./financiamento-importacao";
describe("normalizarParcelas", () => {
  const p = (numero, vencimento, principal = 1000) => ({ numero, vencimento, principal, juros_agente: 10, juros_repasse: 0, juros: 10, total: principal + 10, status: "a_vencer", data_pagamento: null, valor_liquidado: null, multiplas_amortizacoes: false, trecho: "" });
  it("carência e amortização com a mesma 'parcela 1' são renumeradas pela data", () => {
    const r = normalizarParcelas([p(1, "2025-12-17", 0), p(1, "2026-01-17"), p(2, "2026-02-17")]);
    expect(r.parcelas.map((x) => [x.numero, x.vencimento])).toEqual([[1, "2025-12-17"], [2, "2026-01-17"], [3, "2026-02-17"]]);
  });
  it("linha repetida (mesmo vencimento e valores) é ignorada, não somada", () => {
    const r = normalizarParcelas([p(1, "2026-01-17"), p(1, "2026-01-17"), p(2, "2026-02-17")]);
    expect(r.parcelas).toHaveLength(2);
    expect(r.parcelas.map((x) => x.numero)).toEqual([1, 2]);
  });
});

import { dividirPrestacoes } from "./financiamento-importacao";
describe("dividirPrestacoes (documento só com o valor da prestação)", () => {
  it("RCI 00690864965: 36 × R$ 3.476,61 a 16,21% a.a. fecham o saldo de R$ 100.121,02", () => {
    const venc = Array.from({ length: 36 }, (_, i) => { const d = new Date(Date.UTC(2025, 9 + i, 30)); if (d.getUTCDate() !== 30) d.setUTCDate(0); return d.toISOString().slice(0, 10); });
    const lidas = venc.map((v, i) => ({ numero: i + 1, vencimento: v, principal: 0, juros_agente: 0, juros_repasse: 0, juros: 0, total: 3476.61, status: "a_vencer", data_pagamento: null, valor_liquidado: null, multiplas_amortizacoes: false, trecho: "" }));
    const r = dividirPrestacoes(lidas, 100121.02, 0.1621, "2025-09-30");
    const soma = r.parcelas.reduce((s, p) => s + p.principal, 0);
    expect(Math.round(soma * 100) / 100).toBe(100121.02);
    expect(r.parcelas[0].juros).toBeGreaterThan(1200);
    expect(Math.abs(r.parcelas.at(-1).principal + r.parcelas.at(-1).juros - 3476.61)).toBeLessThan(10);
  });
  it("não mexe quando o documento já separa juros e amortização", () => {
    const p = { numero: 1, vencimento: "2026-01-10", principal: 900, juros_agente: 100, juros_repasse: 0, juros: 100, total: 1000, status: "a_vencer", data_pagamento: null, valor_liquidado: null, multiplas_amortizacoes: false, trecho: "" };
    expect(dividirPrestacoes([p], 900, 0.15, "2025-12-10").aviso).toBeNull();
  });
});
