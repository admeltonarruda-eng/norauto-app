import { describe, expect, test } from "bun:test";
import { saldoDoContrato, somaAditivos } from "./contract-balance";

const base = { contratadoBase: 120000, aditivosValor: 0, aprovadoLiquido: 0, emAprovacaoLiquido: 0, provisionado: 0, faturado: 0, mensalRef: 10000, fimPrazo: "2026-12-31", hoje: "2026-07-01" };

describe("saldo do contrato", () => {
  test("saldo físico desconta o aprovado e o financeiro desconta o faturado, lado a lado", () => {
    const s = saldoDoContrato({ ...base, aprovadoLiquido: 50000, faturado: 40000 });
    expect(s.saldoFisico).toBe(70000);
    expect(s.saldoFinanceiro).toBe(80000);
  });

  test("aditivo de valor aumenta o valor atual e o saldo; supressão diminui", () => {
    expect(somaAditivos([{ valor_acrescimo: 30000 }, { valor_acrescimo: -5000 }])).toBe(25000);
    const s = saldoDoContrato({ ...base, aditivosValor: 25000, aprovadoLiquido: 50000 });
    expect(s.valorAtual).toBe(145000);
    expect(s.saldoFisico).toBe(95000);
  });

  test("valor em aprovação já compromete o saldo disponível", () => {
    const s = saldoDoContrato({ ...base, aprovadoLiquido: 50000, emAprovacaoLiquido: 10000 });
    expect(s.disponivel).toBe(60000);
    expect(s.necessidadeAteFim).toBe(60000);
    expect(s.alerta).toBe("ok");
  });

  test("alerta quando o saldo não cobre os meses restantes", () => {
    const s = saldoDoContrato({ ...base, aprovadoLiquido: 80000 });
    expect(s.disponivel).toBe(40000);
    expect(s.mesesCobertos).toBe(4);
    expect(s.folga).toBe(-20000);
    expect(s.alerta).toBe("insuficiente");
  });

  test("sem saldo quando o comprometido atinge o valor atual", () => {
    expect(saldoDoContrato({ ...base, aprovadoLiquido: 110000, emAprovacaoLiquido: 10000 }).alerta).toBe("sem_saldo");
  });

  test("saldo abaixo de 10% sem prazo restante é saldo baixo", () => {
    const s = saldoDoContrato({ ...base, aprovadoLiquido: 110000, fimPrazo: "2026-06-30" });
    expect(s.mesesRestantes).toBe(0);
    expect(s.alerta).toBe("baixo");
  });
});

import { saldosDaCarteira } from "./contract-balance";
describe("saldo da carteira", () => {
  test("usa mensal × vigência + aditivos e ignora contratos vencidos", () => {
    const rows = {
      contracts: [
        { id: "a", numero_contrato: "1", contratada: "A", status: "ativo", data_inicio: "2026-01-01", data_vencimento: "2026-12-31", termino_aditivo_vigente: null, prazo_indeterminado: false, vigencia_meses: 12 },
        { id: "b", numero_contrato: "2", contratada: "B", status: "vencido", data_inicio: "2024-01-01", data_vencimento: "2024-12-31", termino_aditivo_vigente: null, prazo_indeterminado: false, vigencia_meses: 12 },
      ],
      fronts: [{ contract_id: "a", ativo: true, valor_mensal_medio: 10000, valor_contratual: null }],
      qqp: [],
      meds: [{ contract_id: "a", status: "aprovado", valor_liquido: 80000, valor_bruto: 80000 }],
      aditivos: [{ contract_id: "a", valor_acrescimo: 20000 }],
    };
    const r = saldosDaCarteira(rows, "2026-07-01");
    expect(r.length).toBe(1);
    expect(r[0].saldo.valorAtual).toBe(140000);
    expect(r[0].saldo.saldoFisico).toBe(60000);
    expect(r[0].saldo.alerta).toBe("ok");
  });
});
