import { describe, expect, test } from "bun:test";
import { calcularGlosa, calcularPrazo, resolverConfig, nivelAlerta, statusAtual, avaliarNecessidadeReserva, corteDoPeriodo, CONFIG_PADRAO } from "./reserva-sla";

const base = { ...CONFIG_PADRAO, id: "g", escopo: "global", vigencia_inicio: "2026-01-01", vigencia_fim: null };

describe("prazo da reserva", () => {
  test("24 h corridas", () => {
    expect(calcularPrazo("2026-11-20T15:00:00.000Z", base)).toBe("2026-11-21T15:00:00.000Z");
  });
  test("horas úteis pulam fim de semana e feriado", () => {
    // sexta 20/11 12:00 local (15:00Z), 24 h úteis, segunda 23/11 feriado → termina terça 24/11 12:00 local
    const cfg = { ...base, unidade_contagem: "HORAS_UTEIS", feriados: ["2026-11-23"] };
    expect(calcularPrazo("2026-11-20T15:00:00.000Z", cfg)).toBe("2026-11-24T15:00:00.000Z");
  });
  test("janela operacional só corre das 08 às 18", () => {
    // sexta 17:00 local, 4 h → 1 h sexta + 3 h segunda → segunda 11:00 local (14:00Z)
    const cfg = { ...base, unidade_contagem: "JANELA_OPERACIONAL", sla_horas: 4 };
    expect(calcularPrazo("2026-11-20T20:00:00.000Z", cfg)).toBe("2026-11-23T14:00:00.000Z");
  });
  test("tolerância é somada ao final", () => {
    expect(calcularPrazo("2026-11-20T15:00:00.000Z", { ...base, tolerancia_minutos: 30 })).toBe("2026-11-21T15:30:00.000Z");
  });
});

describe("glosa", () => {
  const prazo = "2026-11-21T15:00:00.000Z";
  test("1 hora de atraso = 1 diária", () => {
    const g = calcularGlosa({ prazo, entrega: "2026-11-21T16:00:00.000Z", corte: prazo, valorDiaria: 200 });
    expect(g).toMatchObject({ status: "GLOSA", dias: 1, valor: 200 });
  });
  test("25 h de atraso = 2 diárias", () => {
    expect(calcularGlosa({ prazo, entrega: "2026-11-22T16:00:00.000Z", corte: prazo, valorDiaria: 200 }).dias).toBe(2);
  });
  test("suspensão reduz a glosa", () => {
    const g = calcularGlosa({ prazo, entrega: "2026-11-22T16:00:00.000Z", corte: prazo, valorDiaria: 200,
      suspensoes: [{ inicio: "2026-11-21T10:00:00.000Z", fim: "2026-11-21T12:00:00.000Z" }] });
    expect(g.dias).toBe(1);
  });
  test("entrega no prazo não glosa", () => {
    expect(calcularGlosa({ prazo, entrega: "2026-11-21T14:00:00.000Z", corte: prazo, valorDiaria: 200 }).status).toBe("SEM_GLOSA");
  });
  test("tetos por evento e por mês", () => {
    const entrega = "2026-11-26T16:00:00.000Z"; // 6 diárias
    expect(calcularGlosa({ prazo, entrega, corte: prazo, valorDiaria: 100, tetoEvento: 3 }).dias).toBe(3);
    expect(calcularGlosa({ prazo, entrega, corte: prazo, valorDiaria: 100, tetoMes: 10, diasJaNoMes: 8 }).dias).toBe(2);
  });
  test("isenção zera o valor", () => {
    expect(calcularGlosa({ prazo, entrega: "2026-11-22T16:00:00.000Z", corte: prazo, valorDiaria: 200, isento: true })).toMatchObject({ status: "ISENTA", valor: 0 });
  });
  test("sem entrega usa a data de corte", () => {
    expect(calcularGlosa({ prazo, entrega: null, corte: corteDoPeriodo("2026-11"), valorDiaria: 10 }).dias).toBe(10);
  });
});

describe("configuração", () => {
  const cfgs = [
    { ...base, id: "g1" },
    { ...base, id: "ct", escopo: "contrato", contract_id: "c1", sla_horas: 12 },
    { ...base, id: "cl", escopo: "cliente", cliente_cnpj: "12.345.678/0001-90", sla_horas: 6 },
    { ...base, id: "ct-velho", escopo: "contrato", contract_id: "c2", vigencia_fim: "2026-06-30" },
  ];
  test("cliente vence contrato", () => {
    expect(resolverConfig(cfgs, { clienteCnpj: "12345678000190", contractId: "c1" }, "2026-11-20T12:00:00Z").config.id).toBe("cl");
  });
  test("contrato vence global", () => {
    expect(resolverConfig(cfgs, { contractId: "c1" }, "2026-11-20T12:00:00Z").config.id).toBe("ct");
  });
  test("versão vencida não vale e o global vem com alerta", () => {
    const r = resolverConfig(cfgs, { contractId: "c2" }, "2026-11-20T12:00:00Z");
    expect(r.config.id).toBe("g1");
    expect(r.alerta).not.toBeNull();
  });
  test("sem configuração avisa", () => {
    expect(resolverConfig([], {}, "2026-11-20T12:00:00Z").alerta).not.toBeNull();
  });
});

test("alertas 50/75/90", () => {
  expect(nivelAlerta("2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z", "2026-11-20T19:00:00Z").nivel).toBe(75);
  expect(nivelAlerta("2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z", "2026-11-20T22:00:00Z").nivel).toBe(90);
});
test("status vira prazo vencido", () => {
  expect(statusAtual({ status: "PROGRAMADA", prazo: "2026-11-21T00:00:00Z", entrega: null }, "2026-11-21T01:00:00Z")).toBe("NAO_ENTREGUE");
  expect(statusAtual({ status: "PROGRAMADA", prazo: "2026-11-21T00:00:00Z", entrega: "2026-11-20T20:00:00Z" })).toBe("ENTREGUE_NO_PRAZO");
});
test("preventiva dentro da janela não pede reserva", () => {
  expect(avaliarNecessidadeReserva({ tipo: "preventiva", prazoEstimadoHoras: 8, janelaHoras: 24, criticidade: "NORMAL" }).aplicavel).toBe(false);
  expect(avaliarNecessidadeReserva({ tipo: "corretiva", prazoEstimadoHoras: 8, janelaHoras: 24, criticidade: "NORMAL" }).aplicavel).toBe(true);
});
import { glosasDoPeriodo } from "./reserva-sla";
test("glosas do mês: uma por reserva, aberta fecha no corte, teto mensal por contrato", () => {
  const snap = { teto_diarias_mes: 3 };
  const r = (id, prazo, entrega) => ({ id, contract_id: "c1", status: "PROGRAMADA", t_solicitacao: "2026-11-01T10:00:00Z", prazo_em: prazo, t_entrega_efetiva: entrega,
    valor_diaria_referencia: 100, config_snapshot: snap, config_id: "v1", isencao_aprovada_por: null, isencao_motivo: null });
  const out = glosasDoPeriodo([r("a", "2026-11-02T10:00:00Z", "2026-11-04T09:00:00Z"), r("b", "2026-11-29T10:00:00Z", null)], [], "2026-11");
  expect(out.map((g) => [g.reserva_id, g.dias])).toEqual([["a", 2], ["b", 1]]);
  expect(out[1].corte_em).not.toBeNull();
});
