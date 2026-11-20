import { describe, expect, it } from "vitest";
import { emAlerta, lancamentosDoAlerta, limitesDe, LIMITES_PADRAO } from "./fin-alertas";

const L = (o) => ({ empresa: "NRT", origem_id: o.data + o.valor, competencia: o.data.slice(0, 8) + "01", descricao: "x", finalidade: null, finalidade_norm: "", tipo: "saida", ...o });

describe("limites de alerta do painel financeiro", () => {
  it("sem configuração o saldo fica vermelho abaixo de R$ 0,00", () => {
    expect(emAlerta("saldo_hoje", -0.01, LIMITES_PADRAO)).toBe(true);
    expect(emAlerta("saldo_hoje", 0, LIMITES_PADRAO)).toBe(false);
  });
  it("limite configurado de R$ 50.000 deixa vermelho um saldo de R$ 40.000", () => {
    const lim = limitesDe([{ indicador: "menor_saldo_30d", limite: "50000" }]);
    expect(emAlerta("menor_saldo_30d", 40000, lim)).toBe(true);
    expect(emAlerta("saldo_hoje", 40000, lim)).toBe(false);
  });
  it("necessidade de caixa fica vermelha só acima do limite", () => {
    const lim = limitesDe([{ indicador: "necessidade_caixa_30d", limite: 10000 }]);
    expect(emAlerta("necessidade_caixa_30d", 10000, lim)).toBe(false);
    expect(emAlerta("necessidade_caixa_30d", 10001, lim)).toBe(true);
  });
  it("detalhamento do menor saldo traz as saídas entre amanhã e o pior dia, maior primeiro", () => {
    const ls = [L({ data: "2026-11-20", valor: 9 }), L({ data: "2026-11-25", valor: 5 }), L({ data: "2026-12-02", valor: 7 }), L({ data: "2026-12-10", valor: 8 }), L({ data: "2026-11-26", valor: 3, tipo: "entrada" })];
    expect(lancamentosDoAlerta("menor_saldo_30d", ls, "2026-11-20", "2026-12-02").map((l) => l.valor)).toEqual([7, 5]);
  });
});
