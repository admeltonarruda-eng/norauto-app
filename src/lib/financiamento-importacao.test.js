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
