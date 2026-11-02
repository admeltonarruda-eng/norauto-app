import { describe, expect, test } from "bun:test";
import { faturadoAcumulado, receitaContrato, valorContratado } from "./contract-revenue";

const contrato = { id: "c1", data_inicio: "2026-01-01", data_vencimento: "2026-12-31", prazo_indeterminado: false, vigencia_meses: 12 };

describe("receita por contrato", () => {
  test("valor contratual usa QQP quando existe, senão mensal × vigência", () => {
    expect(valorContratado(contrato, 500000, 10000).valor).toBe(500000);
    expect(valorContratado(contrato, 0, 10000).valor).toBe(120000);
    expect(valorContratado({ ...contrato, prazo_indeterminado: true }, 0, 10000).valor).toBe(120000);
  });

  test("aditivos de valor entram no valor contratual", () => {
    const r = receitaContrato({ contrato, qqpTotal: 0, mensalRef: 10000, ciclos: [], hoje: "2026-07-01", aditivosValor: 30000 });
    expect(r.contratado).toBe(150000);
  });

  test("faturado soma só ciclos com NF emitida, usando a medição quando o valor faturado está vazio", () => {
    expect(faturadoAcumulado([
      { nf_emitida_em: "2026-02-05", valor_faturado: 10000 },
      { nf_emitida_em: "2026-03-05", valor_faturado: null, valor_medicao: 9000 },
      { nf_emitida_em: null, valor_faturado: 50000 },
    ])).toBe(19000);
  });

  test("saldo, meses restantes e ritmo mensal necessário até o fim do prazo", () => {
    const r = receitaContrato({ contrato, qqpTotal: 0, mensalRef: 10000, ciclos: [{ nf_emitida_em: "2026-06-05", valor_faturado: 60000 }], hoje: "2026-07-01" });
    expect(r.contratado).toBe(120000);
    expect(r.faturado).toBe(60000);
    expect(r.saldo).toBe(60000);
    expect(r.mesesRestantes).toBe(6);
    expect(r.ritmoNecessario).toBe(10000);
    expect(r.situacao).toBe("no_ritmo");
  });

  test("faturamento atrasado em relação ao prazo é sinalizado", () => {
    const r = receitaContrato({ contrato, qqpTotal: 0, mensalRef: 10000, ciclos: [{ nf_emitida_em: "2026-02-05", valor_faturado: 10000 }], hoje: "2026-09-01" });
    expect(r.situacao).toBe("abaixo_ritmo");
  });

  test("término do aditivo estende o prazo; faturar acima do contratado é sinalizado", () => {
    const r = receitaContrato({ contrato: { ...contrato, termino_aditivo_vigente: "2027-06-30" }, qqpTotal: 0, mensalRef: 10000, ciclos: [], hoje: "2027-01-10" });
    expect(r.fimPrazo).toBe("2027-06-30");
    expect(r.situacao).not.toBe("vencido");
    const ex = receitaContrato({ contrato, qqpTotal: 0, mensalRef: 10000, ciclos: [{ nf_emitida_em: "2026-05-01", valor_faturado: 130000 }], hoje: "2026-06-01" });
    expect(ex.situacao).toBe("excedido");
    expect(ex.excedente).toBe(10000);
  });
});
