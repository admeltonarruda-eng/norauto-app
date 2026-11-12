import { describe, expect, test } from "bun:test";
import { aplicarRepactuacao, atribuirLancamentos, historicoQuinzenal, memoriaDeCalculo, mesesRetroativos, pontosDePreco, ultimos12Meses } from "./repactuacao-combustivel";

const C = [
  { id: "voto", numero_contrato: "CTR24117669", contratada: "VOTORANTIM CIMENTOS S.A.", cnpj: "01.637.895/0001-32" },
  { id: "refin", numero_contrato: "306.2025", contratada: "COMPANHIA REFINADORA DA AMAZÔNIA", cnpj: "04.471.230/0001-10" },
  { id: "arc1", numero_contrato: "CTR012.2026", contratada: "ARCADIS LOGOS S.A", cnpj: "07.939.296/0001-00" },
  { id: "arc2", numero_contrato: "CTR019.2026", contratada: "ARCADIS LOGOS S.A", cnpj: "07.939.296/0002-91" },
  { id: "stihl", numero_contrato: "CTR028.2025", contratada: "STIHL FERRAMENTAS MOTORIZADAS LTDA", cnpj: "90.000.000/0001-00" },
];
const V = [
  { id: "v1", placa: "AAA1A11", contract_id: "voto" }, { id: "v2", placa: "BBB2B22", contract_id: "refin" },
  { id: "v3", placa: "CCC3C33", contract_id: "arc2" }, { id: "v4", placa: "DDD4D44", contract_id: "stihl" },
];
let n = 0;
const L = (veiculo_id, contrato_ref, extra = {}) => ({ id: `l${++n}`, data: "2026-05-10", placa: V.find((v) => v.id === veiculo_id)?.placa ?? "XXX0X00", veiculo_id, contrato_ref, combustivel: "DIESEL S10", litros: 100, valor_total: 700, km: null, ...extra });
const de = (lancs) => Object.fromEntries(atribuirLancamentos(lancs, V, C).map((a) => [a.lanc.id, [a.contractId, a.motivo]]));

describe("a qual contrato pertence cada abastecimento", () => {
  test("nome com erro de digitação (VOTORANTIN, STHIL) cai no contrato certo", () => {
    const a = L("v1", "VOTORANTIN"), b = L("v4", "STHIL FERRAMENTAS MOTORIZADAS");
    const r = de([a, b]);
    expect(r[a.id]).toEqual(["voto", "referencia"]);
    expect(r[b.id]).toEqual(["stihl", "referencia"]);
  });

  test("texto diferente do nome do cliente é aprendido pelos veículos (AGROPALMA → Companhia Refinadora)", () => {
    const xs = [L("v2", "AGROPALMA S/A"), L("v2", "AGROPALMA S/A"), L("v2", "AGROPALMA S/A"), L(null, "AGROPALMA S/A")];
    const r = de(xs);
    expect(r[xs[3].id]).toEqual(["refin", "referencia_aprendida"]);
  });

  test("veículo reserva/disponível na data não conta para o contrato onde ele está hoje", () => {
    const a = L("v1", "RESERVA BARCARENA"), b = L("v1", "DISPONÍVEL");
    const r = de([a, b]);
    expect(r[a.id]).toEqual([null, "reserva"]);
    expect(r[b.id]).toEqual([null, "reserva"]);
  });

  test("cliente com dois contratos: vale o contrato atual do veículo", () => {
    const a = L("v3", "ARCADIS");
    expect(de([a])[a.id]).toEqual(["arc2", "referencia"]);
  });

  test("lançado para Votorantim num veículo hoje da Stihl conta para a Votorantim", () => {
    const a = L("v4", "VOTORANTIM");
    expect(de([a])[a.id]).toEqual(["voto", "referencia"]);
  });

  test("sem contrato no lançamento usa o contrato atual do veículo", () => {
    const a = L("v4", null);
    expect(de([a])[a.id]).toEqual(["stihl", "veiculo_no_contrato"]);
  });
});

describe("período de 12 meses", () => {
  test("termina no mês escolhido e começa 11 meses antes", () => {
    const m = ultimos12Meses("2026-10");
    expect(m.length).toBe(12);
    expect(m[0]).toBe("2025-11");
    expect(m[11]).toBe("2026-10");
  });
});

describe("memória de cálculo (valores da carta enviada à STIHL)", () => {
  test("26,77% de variação × 17% de participação = 4,55% de impacto", () => {
    const m = memoriaDeCalculo([], { comparacao: "pico", participacao: 0.17, variacaoManual: 0.2677 });
    expect(m.impacto).toBe(0.0455);
  });

  test("diesel de R$ 5,69 para R$ 7,34 = 29,00% pelo maior preço", () => {
    const lancs = [
      { id: "a", data: "2025-10-05", placa: "X", veiculo_id: null, contrato_ref: null, combustivel: "DIESEL", litros: 100, valor_total: 569, km: null },
      { id: "b", data: "2026-04-05", placa: "X", veiculo_id: null, contrato_ref: null, combustivel: "DIESEL", litros: 100, valor_total: 734, km: null },
      { id: "c", data: "2026-04-20", placa: "X", veiculo_id: null, contrato_ref: null, combustivel: "DIESEL", litros: 100, valor_total: 699, km: null },
    ];
    const pts = pontosDePreco(historicoQuinzenal(lancs, "Diesel S10", ultimos12Meses("2026-09")));
    const m = memoriaDeCalculo(pts, { comparacao: "pico", participacao: 0.17 });
    expect(m.precoBase).toBe(5.69);
    expect(m.precoComparado).toBe(7.34);
    expect(m.variacao).toBe(0.29);
    const u = memoriaDeCalculo(pts, { comparacao: "ultimo", participacao: 0.17 });
    expect(u.precoComparado).toBe(6.99);
  });

  test("preço base informado substitui a primeira quinzena", () => {
    const pts = [{ rotulo: "x", mes: "2026-04", quinzena: 1, preco: 7.34, litros: 10 }];
    const m = memoriaDeCalculo(pts, { comparacao: "pico", participacao: 0.17, precoBaseManual: 5.69 });
    expect(m.variacao).toBe(0.29);
  });

  test("4,55% sobre os itens do contrato dá os novos valores da carta", () => {
    const r = aplicarRepactuacao([
      { descricao: "Master MBUS R007A81", valor: 20438.83 },
      { descricao: "Master MBUS R007A74", valor: 19637.31 },
      { descricao: "Viagens Extras", valor: 997.24 },
    ], 0.0455);
    expect(r.linhas.map((l) => l.novo)).toEqual([21368.8, 20530.81, 1042.61]);
  });

  test("retroativo de abril/2026 a outubro/2026 = 7 meses", () => {
    expect(mesesRetroativos("2026-04-01", "2026-10")).toBe(7);
    expect(mesesRetroativos("2026-11-01", "2026-10")).toBe(0);
  });
});
