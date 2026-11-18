import { describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  gerarCronograma, gerarDatas, jurosPeriodo, taxaTotalAa, proximoDiaUtil, saldoDevedor, checarFechamento, compararJuros,
  conciliarParcela, cet, simular, recomendarAcao, detectarAnomalias, resumoContrato, indicadoresCarteira, alertasContrato, ativoCompleto, somaMeses,
} from "./financiamento";
import { lerExtratoItauFiname, detectarLayout, empresaPorCnpj, tipoAtivoPorDescricao, normCredor } from "./financiamento-leitura";

const FIX = "src/lib/__fixtures__/financiamento";
const linhas = (n) => JSON.parse(fs.readFileSync(`${FIX}/itau_extrato_${n}.json`, "utf8"));
const contratoDe = (leitura, taxas, extra = {}) => ({
  id: "c1", numero: leitura.campos.numero.valor, credor: "Itaú", valorFinanciado: leitura.campos.valor_financiado.valor,
  dataLiberacao: leitura.campos.data_liberacao.valor, taxas, sistema: "SAC", saldoBanco: leitura.campos.saldo_banco.valor, saldoBancoEm: leitura.campos.saldo_banco_em.valor,
  qtdParcelas: leitura.campos.qtd_parcelas.valor, amortizacaoMeses: 54,
  parcelas: leitura.parcelas.map((p) => ({ numero: p.numero, vencimento: p.vencimento, principal: p.principal, jurosAgente: p.juros_agente, jurosRepasse: p.juros_repasse, juros: p.juros, total: p.total, status: p.status, dataPagamento: p.data_pagamento, valorPago: p.valor_liquidado })),
  ...extra,
});
// CCB 401887274: remuneração BNDES 14,39% a.a. + remuneração Itaú 1,70% a.a. (taxa total 16,33%).
const TAXAS_887 = { repasseAa: 0.1439, agenteAa: 0.017, base: "act" };

describe("leitor do extrato Itaú FINAME", () => {
  it("lê cabeçalho e as 56 parcelas do contrato 401887274", () => {
    const l = lerExtratoItauFiname(linhas("401887274"));
    expect(detectarLayout(linhas("401887274"))).toBe("itau_finame_extrato");
    expect(l.campos.numero.valor).toBe("401887274");
    expect(l.campos.valor_financiado.valor).toBe(1380000);
    expect(l.campos.saldo_banco.valor).toBe(1385158.44);
    expect(l.campos.data_liberacao.valor).toBe("2026-01-21");
    expect(l.campos.taxa_total_aa.valor).toBeCloseTo(0.1633463, 7);
    expect(l.parcelas).toHaveLength(56);
    expect(l.parcelas[2]).toMatchObject({ numero: 3, vencimento: "2026-09-15", principal: 25555.56, juros_agente: 1869.9, juros_repasse: 14819.82, total: 42245.28, status: "a_vencer" });
    expect(l.parcelas[55].principal).toBe(25555.32);
    expect(l.campos.amortizacao_meses.valor).toBe(54);
    expect(l.avisos).toEqual([]);
  });
  it("lê parcela paga com data e valor liquidado (401676671)", () => {
    const l = lerExtratoItauFiname(linhas("401676671"));
    expect(l.parcelas[0]).toMatchObject({ status: "paga", data_pagamento: "2025-11-17", valor_liquidado: 140180.72, total: 138974.09 });
    expect(l.parcelas).toHaveLength(68);
  });
});

describe("juros BNDES/FINAME", () => {
  it("taxa total é a composição das duas taxas: (1+14,39%)×(1+1,70%)−1 = 16,33463%", () => {
    expect(taxaTotalAa(TAXAS_887)).toBeCloseTo(0.16334630, 7);
  });
  it("juros pro-rata por dias corridos batem com o banco (parcela 3: 29 dias)", () => {
    const j = jurosPeriodo(1380000, "2026-08-17", "2026-09-15", TAXAS_887);
    expect(Math.abs(j.repasse - 14819.82)).toBeLessThan(0.5);
    expect(Math.abs(j.agente - 1869.9)).toBeLessThan(1);
  });
  it("vencimento no fim de semana/feriado vai para o próximo dia útil (Carnaval 2026)", () => {
    expect(proximoDiaUtil("2026-02-15")).toBe("2026-02-18");
    expect(proximoDiaUtil("2026-08-15")).toBe("2026-08-17");
  });
  it("gera as mesmas datas do banco: 2 de encargos trimestrais + 54 amortizações a partir de 15/09/2026", () => {
    const d = gerarDatas({ primeiroEncargo: "2026-05-15", periodicidadeEncargoMeses: 3, primeiraAmortizacao: "2026-09-15", nAmortizacoes: 54, diaVencimento: 15 });
    const banco = lerExtratoItauFiname(linhas("401887274")).parcelas.map((p) => p.vencimento);
    expect(d.map((x) => x.vencimento)).toEqual(banco);
  });
  it("cronograma SAC recalculado fecha em zero e cada parcela bate com o banco em até R$ 2", () => {
    const banco = lerExtratoItauFiname(linhas("401887274")).parcelas;
    const cr = gerarCronograma({ valorFinanciado: 1380000, dataLiberacao: "2026-01-21", sistema: "SAC", taxas: TAXAS_887, plano: { primeiroEncargo: "2026-05-15", periodicidadeEncargoMeses: 3, primeiraAmortizacao: "2026-09-15", nAmortizacoes: 54, diaVencimento: 15 } });
    expect(cr).toHaveLength(56);
    expect(cr.at(-1).saldoApos).toBe(0);
    expect(cr.at(-1).principal).toBe(25555.32);
    const pior = Math.max(...cr.map((p, i) => Math.abs(p.total - banco[i].total)));
    expect(pior).toBeLessThan(2);
  });
  it("em ano bissexto o dia vale 1/366 (parcela 30: 29 dias em 2028 → banco R$ 8.321,40)", () => {
    const j = jurosPeriodo(1380000 - 27 * 25555.56, "2028-11-16", "2028-12-15", TAXAS_887);
    expect(Math.abs(j.total - 8321.4)).toBeLessThan(0.5);
  });
});

describe("saldo, fechamento e CET", () => {
  const l = lerExtratoItauFiname(linhas("401887274"));
  const c = contratoDe(l, TAXAS_887);
  it("saldo calculado em 30/01/2026 = principal + juros de 9 dias ≈ saldo do banco R$ 1.385.158,44", () => {
    const s = saldoDevedor(c, "2026-01-30");
    expect(s.principal).toBe(1380000);
    expect(Math.abs(s.total - 1385158.44)).toBeLessThan(1);
  });
  it("cronograma do extrato fecha em zero dentro da tolerância de arredondamento", () => {
    expect(checarFechamento(1380000, c.parcelas, 0.05)).toMatchObject({ fecha: true, residual: 0 });
    expect(checarFechamento(1380000, c.parcelas.slice(0, -1), 0.05).fecha).toBe(false);
  });
  it("sem tarifas nem IOF, o CET anual é a própria taxa composta (~16,33%)", () => {
    expect(cet(c)).toBeCloseTo(0.1633, 3);
  });
  it("IOF e tarifas na contratação elevam o CET acima da taxa nominal", () => {
    expect(cet({ ...c, iof: 20000, tac: 5000 })).toBeGreaterThan(0.17);
  });
  it("juros do banco conferem com os recalculados (nenhuma diferença acima de R$ 2)", () => {
    expect(compararJuros(c, 2).filter((x) => !x.ok)).toEqual([]);
  });
  it("sem divergências no contrato 401887274 quando o ativo está completo", () => {
    expect(detectarAnomalias({ ...c, ativoCompleto: true, taxaExtrato: l.campos.taxa_total_aa.valor })).toEqual([]);
  });
  it("taxa do extrato diferente da composição do contrato vira divergência", () => {
    const d = detectarAnomalias({ ...c, ativoCompleto: true, taxaExtrato: 0.18 });
    expect(d.map((x) => x.tipo)).toContain("taxa");
  });
  it("contrato sem placa/chassi/NF fica com pendência de ativo", () => {
    expect(ativoCompleto([{ nota_fiscal: "123", chassi: "9BM", placa: null }])).toBe(false);
    expect(ativoCompleto([])).toBe(false);
    expect(detectarAnomalias({ ...c, ativoCompleto: false }).map((x) => x.tipo)).toContain("sem_ativo");
  });
});

describe("conciliação de parcelas", () => {
  const TOL = { valor: 1, pctAjuste: 0.02, dias: 3, arredondamento: 0.05 };
  it("pago igual ao devido na data = conciliado", () => {
    expect(conciliarParcela({ total: 42245.28, vencimento: "2026-09-15" }, [{ data: "2026-09-15", valor: 42245.5 }], TOL).faixa).toBe("conciliado");
  });
  it("pago R$ 1.206,63 a mais (0,87%) = conciliado com ajuste (atualização de encargos) — parcela 1 do 401676671", () => {
    const r = conciliarParcela({ total: 138974.09, vencimento: "2025-11-17" }, [{ data: "2025-11-17", valor: 140180.72 }], TOL);
    expect(r.faixa).toBe("ajuste");
    expect(r.diferenca).toBe(1206.63);
  });
  it("diferença acima de 2% = divergente", () => {
    expect(conciliarParcela({ total: 10000, vencimento: "2026-01-15" }, [{ data: "2026-01-15", valor: 10500 }], TOL).faixa).toBe("divergente");
  });
  it("duas amortizações na mesma parcela somam", () => {
    expect(conciliarParcela({ total: 1000, vencimento: "2026-01-15" }, [{ data: "2026-01-15", valor: 600 }, { data: "2026-01-15", valor: 400 }], TOL).faixa).toBe("conciliado");
  });
  it("sem pagamento = pendente", () => {
    expect(conciliarParcela({ total: 1000, vencimento: "2026-01-15" }, [], TOL).faixa).toBe("pendente");
  });
  it("recomenda a ação mais usada em casos resolvidos do mesmo banco", () => {
    const r = recomendarAcao("valor_pago", "ITAU", [
      { tipo: "valor_pago", credor: "ITAU", acao: "tarifa" }, { tipo: "valor_pago", credor: "ITAU", acao: "tarifa" }, { tipo: "valor_pago", credor: "BV", acao: "amortizacao_extra" },
    ]);
    expect(r.acao).toBe("tarifa");
    expect(recomendarAcao("valor_pago", "ITAU", []).acao).toBe("aceitar_ajuste");
  });
});

describe("simulação e carteira", () => {
  const l = lerExtratoItauFiname(linhas("401887274"));
  const c = contratoDe(l, TAXAS_887);
  it("amortização extraordinária de R$ 300 mil reduzindo prazo economiza juros e encurta o contrato", () => {
    const s = simular(c, "2026-10-20", 300000, "reduzir_prazo");
    expect(s.economia).toBeGreaterThan(0);
    expect(s.parcelasDepois).toBeLessThan(s.parcelasAntes);
    expect(Math.abs(s.fluxo.reduce((t, p) => t + p.principal, 0) - (1380000 - 2 * 25555.56 - 300000))).toBeLessThan(0.05);
  });
  it("reduzir parcela mantém a quantidade de parcelas e economiza menos que reduzir prazo", () => {
    const a = simular(c, "2026-10-20", 300000, "reduzir_parcela");
    const b = simular(c, "2026-10-20", 300000, "reduzir_prazo");
    expect(a.parcelasDepois).toBe(a.parcelasAntes);
    expect(a.economia).toBeLessThan(b.economia);
  });
  it("quitação total paga saldo + juros corridos e economiza todos os juros futuros restantes", () => {
    const s = simular(c, "2026-01-30", 0, "quitacao");
    expect(Math.abs(s.valorAporte - 1385158.44)).toBeLessThan(1);
    expect(s.economia).toBeGreaterThan(400000);
  });
  it("resumo: 0% amortizado e desembolso futuro até o fim = soma das parcelas", () => {
    const r = resumoContrato(c, "2026-01-30");
    expect(r.pctAmortizado).toBe(0);
    expect(r.parcelasRestantes).toBe(56);
    expect(r.desembolso.ate_fim).toBeCloseTo(c.parcelas.reduce((s, p) => s + p.total, 0), 1);
    expect(r.desembolso.m12).toBeLessThan(r.desembolso.m24);
  });
  it("carteira: custo médio ponderado pelo saldo e concentração por banco somam 100%", () => {
    const base = { tipoAtivo: "onibus", empresa: "LOG", ativoCompleto: true, camposObrigatorios: { preenchidos: 11, total: 11 }, divergenciasAbertas: 0, parcelasConciliadas: 0, parcelasComPagamento: 0 };
    const k = indicadoresCarteira([{ ...c, ...base }, { ...c, ...base, id: "c2", credor: "CNH", taxas: { agenteAa: 0.133333, base: 365 } }], "2026-01-30");
    expect(k.porCredor.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(1, 6);
    expect(k.custoMedioPonderado).toBeGreaterThan(0.133);
    expect(k.custoMedioPonderado).toBeLessThan(0.1634);
    expect(k.projecao24m).toHaveLength(24);
  });
  it("alerta de parcela vencendo em 7 dias e de parcela vencida", () => {
    const base = { tipoAtivo: "onibus", empresa: "LOG", ativoCompleto: true, camposObrigatorios: { preenchidos: 1, total: 1 }, divergenciasAbertas: 0, parcelasConciliadas: 0, parcelasComPagamento: 0 };
    expect(alertasContrato({ ...c, ...base }, "2026-05-10").map((a) => a.regra)).toContain("vence_7_dias");
    // Sem data de extrato, mas com pagamento registrado: o que venceu e não foi pago é atraso.
    const comPagamento = { ...c, ...base, saldoBancoEm: null, parcelas: c.parcelas.map((p, i) => (i === 0 ? { ...p, status: "paga", valorPago: p.total, dataPagamento: p.vencimento } : p)) };
    expect(alertasContrato(comPagamento, "2026-09-20").map((a) => a.regra)).toContain("parcela_vencida");
  });
  it("parcela vencida depois do último extrato fica 'a confirmar', não em atraso", () => {
    const base = { tipoAtivo: "onibus", empresa: "LOG", ativoCompleto: true, camposObrigatorios: { preenchidos: 1, total: 1 }, divergenciasAbertas: 0, parcelasConciliadas: 0, parcelasComPagamento: 0 };
    // Extrato de 30/01/2026; em 20/05/2026 a parcela de 15/05/2026 ainda não foi confirmada pelo banco.
    const regras = alertasContrato({ ...c, ...base }, "2026-05-20").map((a) => a.regra);
    expect(regras).toContain("extrato_desatualizado");
    expect(regras).not.toContain("parcela_vencida");
    const r = resumoContrato(c, "2026-05-20");
    expect(r.emAtraso.parcelas).toBe(0);
    expect(r.aConfirmar.parcelas).toBe(1);
  });
});

describe("contrato só com a CCB (sem extrato do banco)", () => {
  // Carbank/VW 13829718: R$ 136.500,29, 18,44% a.a., 48 prestações Price a partir de 16/01/2026, emitido em 16/12/2025.
  const datas = Array.from({ length: 48 }, (_, i) => ({ vencimento: somaMeses("2026-01-16", i), tipo: "amortizacao" }));
  const taxas = { agenteAa: 0.1844, base: 365 };
  const cr = gerarCronograma({ valorFinanciado: 136500.29, dataLiberacao: "2025-12-16", sistema: "PRICE", taxas, datas });
  const c = { id: "vw", numero: "13829718", credor: "Banco Volkswagen", valorFinanciado: 136500.29, dataLiberacao: null, dataEmissao: "2025-12-16", taxas, sistema: "PRICE", iof: 4267.04, tarifas: 292,
    saldoBanco: null, saldoBancoEm: null, parcelas: cr.map((p) => ({ ...p, status: "a_vencer" })) };
  const base = { tipoAtivo: "leve", empresa: "NRT", ativoCompleto: true, camposObrigatorios: { preenchidos: 1, total: 1 }, divergenciasAbertas: 0, parcelasConciliadas: 0, parcelasComPagamento: 0 };
  it("as 11 parcelas já vencidas em 18/11/2026 ficam a confirmar, não em atraso", () => {
    const r = resumoContrato(c, "2026-11-18");
    expect(r.emAtraso.parcelas).toBe(0);
    expect(r.aConfirmar.parcelas).toBe(11);
    expect(r.parcelasRestantes).toBe(37);
    const regras = alertasContrato({ ...c, ...base }, "2026-11-18").map((a) => a.regra);
    expect(regras).toContain("sem_extrato");
    expect(regras).not.toContain("parcela_vencida");
  });
  it("saldo presume as parcelas a confirmar pagas: principal = saldo após a parcela 11", () => {
    const s = saldoDevedor(c, "2026-11-18");
    expect(s.presumidas).toBe(11);
    expect(s.principal).toBeCloseTo(cr[10].saldoApos, 2);
    expect(s.jurosVencidos).toBe(0);
  });
  it("sem data de liberação o CET usa a emissão e fica acima da taxa por causa do IOF e tarifas", () => {
    expect(cet(c)).toBeGreaterThan(0.1844);
    expect(cet(c)).toBeLessThan(0.23);
  });
});

describe("Price com 1º vencimento longo (CNH 2356620)", () => {
  // R$ 419.210,80 a 16,08% a.a., emitido em 22/09/2025, 58 prestações a partir de 17/12/2025 (86 dias de carência); soma das parcelas no CET: R$ 606.771,06.
  const taxas = { agenteAa: 0.1608, base: "act" };
  const datas = gerarDatas({ primeiroEncargo: null, periodicidadeEncargoMeses: 1, primeiraAmortizacao: "2025-12-17", nAmortizacoes: 58 });
  const cr = gerarCronograma({ valorFinanciado: 419210.8, dataLiberacao: "2025-09-22", sistema: "PRICE", taxas, datas });
  it("prestação considera os 86 dias até o 1º vencimento (≈ R$ 10.461,57 do banco, até 0,5%)", () => {
    expect(Math.abs(cr[1].total - 606771.06 / 58) / (606771.06 / 58)).toBeLessThan(0.005);
    expect(cr[0].total).toBe(cr[1].total);
  });
  it("as 58 parcelas amortizam (a 1ª incorpora juros ao saldo) e o cronograma fecha em zero, sem divergência de prazo", () => {
    expect(cr).toHaveLength(58);
    expect(cr.at(-1).saldoApos).toBe(0);
    const c = { id: "cnh", numero: "2356620", credor: "CNH", valorFinanciado: 419210.8, dataLiberacao: null, dataEmissao: "2025-09-22", taxas, sistema: "PRICE", qtdParcelas: 58, amortizacaoMeses: 58,
      parcelas: cr.map((p) => ({ ...p, status: "a_vencer" })), ativoCompleto: true };
    expect(detectarAnomalias(c).map((d) => d.tipo)).not.toContain("prazo_parcelas");
  });
  it("Toyota 3130916/26: 48 meses exatos a 17,876557% a.a. dão a prestação do contrato, R$ 27.361,47 (±1 centavo)", () => {
    const d = gerarDatas({ primeiroEncargo: null, periodicidadeEncargoMeses: 1, primeiraAmortizacao: "2026-07-22", nAmortizacoes: 48 });
    expect(Math.abs(gerarCronograma({ valorFinanciado: 955762.47, dataLiberacao: "2026-06-22", sistema: "PRICE", taxas: { agenteAa: 0.17876557, base: "act" }, datas: d })[1].total - 27361.47)).toBeLessThanOrEqual(0.01);
  });
});

describe("apoio", () => {
  it("identifica empresa, tipo de ativo e banco", () => {
    expect(empresaPorCnpj("30.181.350/0001-62")).toBe("LOG");
    expect(empresaPorCnpj("83.368.837/0001-15")).toBe("NRT");
    expect(tipoAtivoPorDescricao("MASCARELLO - CARROCERIAS PARA ONIBUS ROMA RODOVIARIO")).toBe("onibus");
    expect(tipoAtivoPorDescricao("IVECO BUS 17-280 CHASSI")).toBe("onibus");
    expect(normCredor("Banco CNH Industrial Capital S.A.")).toBe("CNH");
    expect(normCredor("Itaú Unibanco S.A.")).toBe("ITAU");
  });
});
