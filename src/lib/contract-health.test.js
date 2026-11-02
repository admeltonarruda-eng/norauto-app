import { describe, expect, test } from "bun:test";
import { analisarContrato, resumoCarteira } from "./contract-health";

const hoje = new Date("2026-11-02T00:00:00Z");
const c = (over = {}) => ({ id: "x", numero_contrato: "CTR", contratada: "EMP", cnpj: "00", data_inicio: "2025-01-01", data_vencimento: "2028-01-01", ...over });

describe("prazo do contrato", () => {
  test("data de término passada = vencido e precisa de aditivo", () => {
    const a = analisarContrato(c({ data_vencimento: "2026-10-24" }), hoje);
    expect(a.prazo).toBe("vencido");
    expect(a.precisaAditivo).toBe(true);
  });
  test("vence em até 30 dias = crítico", () => {
    expect(analisarContrato(c({ data_vencimento: "2026-12-02" }), hoje).prazo).toBe("critico");
  });
  test("vence entre 31 e 90 dias = atenção", () => {
    expect(analisarContrato(c({ data_vencimento: "2026-12-31" }), hoje).prazo).toBe("atencao");
  });
  test("mais de 90 dias = no prazo", () => {
    expect(analisarContrato(c({ data_vencimento: "2027-02-01" }), hoje).prazo).toBe("no_prazo");
  });
  test("prazo indeterminado não vence", () => {
    const a = analisarContrato(c({ data_vencimento: "2099-12-31", prazo_indeterminado: true }), hoje);
    expect(a.prazo).toBe("indeterminado");
    expect(a.precisaAditivo).toBe(false);
  });
});

describe("reajuste e renovação", () => {
  test("reajuste com data passada em contrato vigente = atrasado", () => {
    expect(analisarContrato(c({ proximo_reajuste: "2026-10-20" }), hoje).reajusteAtrasado).toBe(true);
  });
  test("reajuste em até 60 dias = próximo", () => {
    expect(analisarContrato(c({ proximo_reajuste: "2026-12-01" }), hoje).reajusteProximo).toBe(true);
  });
  test("SEM REAJUSTE nunca fica atrasado", () => {
    expect(analisarContrato(c({ proximo_reajuste: "2026-01-01", situacao_reajuste: "SEM REAJUSTE" }), hoje).reajusteAtrasado).toBe(false);
  });
  test("situação RENOVAR pede aditivo mesmo no prazo", () => {
    expect(analisarContrato(c({ situacao_reajuste: "RENOVAR" }), hoje).precisaAditivo).toBe(true);
  });
});

test("resumo conta vigentes e vencidos", () => {
  const r = resumoCarteira([c(), c({ id: "y", data_vencimento: "2026-09-01" })], hoje);
  expect(r.vigentes).toBe(1);
  expect(r.porPrazo.vencido).toBe(1);
});
