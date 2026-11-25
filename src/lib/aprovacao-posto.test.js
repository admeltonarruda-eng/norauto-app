import { describe, expect, test } from "bun:test";
import { analisarFaturaPosto, canonico, validarDecisao } from "./aprovacao-posto";

const it = (linha, placa, data, litros, valor, extra = {}) => ({ id: `i${linha}`, linha, data, placa, motorista: null, cupom: `C${linha}`, produto: "OLEO DIESEL S10", categoria: "DIESEL", litros, preco_unitario: null, valor, km: null, abastecimento_id: null, ...extra });
const lanc = (id, origem, placa, data, litros, valor, extra = {}) => ({ id, origem, placa, data, litros, valor_total: valor, km: null, combustivel: "DIESEL", motorista: null, posto: "AUTO POSTO CABANOS", nf_numero: null, veiculo_id: "v", ...extra });
const veiculos = [{ placa: "AAA1A11", ativo: true, km_atual: 0 }, { placa: "BBB2B22", ativo: true, km_atual: 0 }, { placa: "CCC3C33", ativo: true, km_atual: 0 }, { placa: "DDD4D44", ativo: true, km_atual: 0 }];
const fatura = { total_valor: null, periodo_inicio: "2026-10-15", periodo_fim: "2026-10-31", emitente_nome: "AUTO POSTO CABANOS" };

describe("conferência da fatura do posto × planilha × motorista", () => {
  const a = analisarFaturaPosto({
    fatura,
    itens: [
      it(1, "AAA-1A11", "2026-10-15", 50, 400),               // confere com planilha e motorista
      it(2, "BBB2B22", "2026-10-16", 60, 480),                // planilha só tem 50 L / R$ 400
      it(3, "CCC3C33", "2026-10-17", 40, 320),                // nenhuma fonte interna
      it(4, "ZZZ9Z99", "2026-10-18", 10, 80),                 // fora da frota
      it(5, "AAA1A11", "2026-10-15", 50, 400, { cupom: "C1" }), // repetida da linha 1
    ],
    lancamentos: [
      lanc("p1", "planilha_sharepoint", "AAA1A11", "2026-10-15", 50, 400),
      lanc("m1", "motorista_qr", "AAA1A11", "2026-10-15", 50.2, 401),
      lanc("p2", "planilha_sharepoint", "BBB2B22", "2026-10-16", 50, 400),
      lanc("p9", "planilha_sharepoint", "DDD4D44", "2026-10-20", 30, 240), // não faturado
      lanc("x9", "planilha_sharepoint", "DDD4D44", "2026-10-21", 30, 240, { posto: "OUTRO POSTO" }),
    ],
    veiculos,
    doPosto: (l) => l.posto === "AUTO POSTO CABANOS",
  });
  const [l1, l2, l3, l4, l5] = a.linhas;

  test("linha confirmada pela planilha e pelo motorista confere", () => {
    expect(l1.status).toBe("confere");
    expect(l1.planilha.id).toBe("p1");
    expect(l1.motorista.id).toBe("m1");
  });
  test("fatura cobra mais litros que a planilha: divergente e contesta a diferença", () => {
    expect(l2.status).toBe("divergente");
    expect(l2.contestar).toBe(80);
  });
  test("sem nenhum lançamento interno: contesta o valor inteiro", () => {
    expect(l3.status).toBe("so_fatura");
    expect(l3.contestar).toBe(320);
  });
  test("placa fora da frota e linha repetida contestam o valor inteiro", () => {
    expect(l4).toMatchObject({ status: "fora_frota", contestar: 80 });
    expect(l5).toMatchObject({ status: "repetida", contestar: 400 });
  });
  test("lançado no posto e não faturado aparece à parte (só do mesmo posto)", () => {
    expect(a.soInterno.map((x) => x.id)).toEqual(["p9"]);
  });
  test("sugerido para pagar = total − contestado", () => {
    expect(a.totais.fatura).toBe(1680);
    expect(a.totais.contestar).toBe(880);
    expect(a.totais.sugeridoAprovar).toBe(800);
  });
  test("total da fatura maior que a soma das linhas entra no contestado", () => {
    const b = analisarFaturaPosto({ fatura: { ...fatura, total_valor: 450 }, itens: [it(1, "AAA1A11", "2026-10-15", 50, 400)], lancamentos: [lanc("p1", "planilha_sharepoint", "AAA1A11", "2026-10-15", 50, 400)], veiculos });
    expect(b.totais.contestar).toBe(50);
    expect(b.totais.sugeridoAprovar).toBe(400);
  });
  test("preço acima da referência do contrato contesta o excesso", () => {
    const c = analisarFaturaPosto({ fatura, itens: [it(1, "AAA1A11", "2026-10-15", 100, 800, { preco_unitario: 8 })], lancamentos: [lanc("p1", "planilha_sharepoint", "AAA1A11", "2026-10-15", 100, 800)], veiculos, precoReferencia: { COMB: 7.5 } });
    expect(c.linhas[0].status).toBe("divergente");
    expect(c.linhas[0].contestar).toBe(50);
  });
});

describe("decisão do gerente geral", () => {
  const t = { fatura: 1000, sugeridoAprovar: 900 };
  test("aprovar o sugerido não exige justificativa", () => {
    expect(validarDecisao({ decisao: "aprovado_parcial", valorAprovado: 900, justificativa: "" }, t)).toBeNull();
  });
  test("aprovar valor diferente do sugerido exige justificativa", () => {
    expect(validarDecisao({ decisao: "aprovado", valorAprovado: 1000, justificativa: "" }, t)).not.toBeNull();
    expect(validarDecisao({ decisao: "aprovado", valorAprovado: 1000, justificativa: "Posto comprovou os cupons." }, t)).toBeNull();
  });
  test("não aprova mais que a fatura e reprovação exige valor zero e motivo", () => {
    expect(validarDecisao({ decisao: "aprovado_parcial", valorAprovado: 1200, justificativa: "x".repeat(20) }, t)).not.toBeNull();
    expect(validarDecisao({ decisao: "reprovado", valorAprovado: 0, justificativa: "" }, t)).not.toBeNull();
    expect(validarDecisao({ decisao: "reprovado", valorAprovado: 0, justificativa: "Fatura sem cupons fiscais." }, t)).toBeNull();
  });
  test("conteúdo canônico não depende da ordem das chaves", () => {
    expect(canonico({ b: 1, a: [1, { y: 2, x: 1 }] })).toBe(canonico({ a: [1, { x: 1, y: 2 }], b: 1 }));
  });
});

describe("placa corrigida na fatura", () => {
  test("placa corrigida conta como da frota e fica anotada", () => {
    const a = analisarFaturaPosto({
      fatura,
      itens: [it(1, "AAA1A11", "2026-10-15", 50, 400, { placa_original: "AAA-1A12" })],
      lancamentos: [lanc("p1", "planilha_sharepoint", "AAA1A11", "2026-10-15", 50, 400)],
      veiculos,
    });
    expect(a.linhas[0].status).toBe("confere");
    expect(a.linhas[0].inconsistencias[0].tipo).toBe("placa_corrigida");
  });
});

import { podeAssinarPagamento } from "./aprovacao-posto";
describe("quem assina o pagamento do posto", () => {
  test("gerente geral assina", () => expect(podeAssinarPagamento(["gerente_geral"])).toBe(true));
  test("admin assina", () => expect(podeAssinarPagamento(["admin"])).toBe(true));
  test("analista não assina", () => expect(podeAssinarPagamento(["analista", "motorista"])).toBe(false));
});

describe("lançado pela conferência da fatura", () => {
  const base = { fatura, veiculos, doPosto: () => false };
  test("sem lançamento interno fica 'Só na fatura' e é contestado", () => {
    const a = analisarFaturaPosto({ ...base, itens: [it(1, "CCC3C33", "2026-10-17", 40, 320)], lancamentos: [] });
    expect(a.linhas[0].status).toBe("so_fatura");
    expect(a.linhas[0].contestar).toBe(320);
  });
  test("depois de lançado pela fatura passa a Confere e não é contestado", () => {
    const a = analisarFaturaPosto({ ...base, itens: [it(1, "CCC3C33", "2026-10-17", 40, 320, { abastecimento_id: "f1" })],
      lancamentos: [lanc("f1", "fatura_posto", "CCC3C33", "2026-10-17", 40, 320)] });
    expect(a.linhas[0].status).toBe("confere");
    expect(a.linhas[0].contestar).toBe(0);
    expect(a.linhas[0].item_id).toBe("i1");
  });
  test("linhas 3 e 5 da NF 5421 já ligadas ao Monday não ficam sem lançamento", () => {
    const a = analisarFaturaPosto({
      fatura: { ...fatura, periodo_inicio: "2026-11-01", periodo_fim: "2026-11-15" },
      veiculos: [{ placa: "TVQ1C75", ativo: true, km_atual: 68000 }],
      itens: [it(3, "TVQ1C75", "2026-11-05", 114.38, 845.26, { abastecimento_id: "m3", km: 66662 }), it(5, "TVQ1C75", "2026-11-08", 108.56, 802.25, { abastecimento_id: "m5", km: 66984 })],
      lancamentos: [lanc("m3", "monday", "TVQ1C75", "2026-11-05", 114.38, 845.26, { km: 66662 }), lanc("m5", "monday", "TVQ1C75", "2026-11-08", 108.56, 802.25, { km: 66984 })],
    });
    expect(a.linhas.map((l) => l.status)).toEqual(["confere", "confere"]);
    expect(a.totais.soFatura).toBe(0);
    expect(a.totais.sugeridoAprovar).toBe(1647.51);
    expect(a.soInterno).toHaveLength(0);
    expect(a.totais.qtdComPlanilha).toBe(0);
    expect(a.totais.qtdComMotorista).toBe(0);
  });
  test("vínculo existente não esconde diferença de valor nem hodômetro", () => {
    const a = analisarFaturaPosto({ ...base,
      itens: [it(1, "CCC3C33", "2026-10-17", 40, 320, { abastecimento_id: "m1", km: 1000 })],
      lancamentos: [lanc("m1", "monday", "CCC3C33", "2026-10-17", 40, 300, { km: 1200 })] });
    expect(a.linhas[0].status).toBe("divergente");
    expect(a.linhas[0].contestar).toBe(20);
    expect(a.linhas[0].inconsistencias.map((i) => i.tipo)).toContain("km");
  });
  test("registro de outra placa não confirma a linha mesmo com vínculo", () => {
    const a = analisarFaturaPosto({ ...base,
      itens: [it(1, "CCC3C33", "2026-10-17", 40, 320, { abastecimento_id: "m1" })],
      lancamentos: [lanc("m1", "monday", "AAA1A11", "2026-10-17", 40, 320)] });
    expect(a.linhas[0].status).toBe("so_fatura");
    expect(a.linhas[0].contestar).toBe(320);
  });
});
