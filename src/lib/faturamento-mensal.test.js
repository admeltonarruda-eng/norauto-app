import { describe, expect, test } from "bun:test";
import { faturamentoPorContrato, mesDe, totaisPorMes, vigenteNoMes } from "./faturamento-mensal";

const C = { id: "c1", numero_contrato: "CTR1", contratada: "CLIENTE", data_inicio: "2026-03-15", data_vencimento: "2026-12-31", termino_aditivo_vigente: null, prazo_indeterminado: false };
const F = [
  { id: "f1", contract_id: "c1", ativo: true, valor_mensal_medio: 30000, valor_contratual: null },
  { id: "f2", contract_id: "c1", ativo: true, valor_mensal_medio: null, valor_contratual: 10000 },
  { id: "f3", contract_id: "c1", ativo: false, valor_mensal_medio: 99999, valor_contratual: null },
];
const meses = ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
const linha = (extra = {}) => faturamentoPorContrato({ contratos: [C], frentes: F, ciclos: [], medicoes: [], combustivel: [], meses, ...extra })[0];
const mes = (l, m) => l.meses.find((x) => x.mes === m);

describe("faturamento por contrato e mês", () => {
  test("competência em data ou em OUT/2026 vira o mesmo mês", () => {
    expect(mesDe("2026-10-01")).toBe("2026-10");
    expect(mesDe("OUT/2026")).toBe("2026-10");
  });

  test("sem NF nem medição usa a referência das frentes ativas (R$ 40.000), só nos meses de vigência", () => {
    const l = linha();
    expect(mes(l, "2026-02")).toMatchObject({ considerado: 0, fonte: "sem_valor" });
    expect(mes(l, "2026-03")).toMatchObject({ considerado: 40000, fonte: "referencia" });
    expect(vigenteNoMes({ ...C, termino_aditivo_vigente: "2027-06-30" }, "2027-05")).toBe(true);
  });

  test("NF emitida com valor vence a medição e a referência", () => {
    const l = linha({
      ciclos: [{ contract_id: "c1", front_id: "f1", competencia: "2026-04-01", nf_emitida_em: "2026-04-05", valor_faturado: 31250.5, measurement_id: null }],
      medicoes: [{ id: "m1", contract_id: "c1", competencia: "ABR/2026", status: "aprovado", valor_liquido: 50000 }],
    });
    expect(mes(l, "2026-04")).toMatchObject({ considerado: 31250.5, fonte: "nf", nfValor: 31250.5 });
  });

  test("NF sem valor usa o líquido da medição vinculada; sem medição, a referência da frente (estimada)", () => {
    const l = linha({
      ciclos: [
        { contract_id: "c1", front_id: "f1", competencia: "2026-05-01", nf_emitida_em: "2026-05-03", valor_faturado: null, measurement_id: "m2" },
        { contract_id: "c1", front_id: "f2", competencia: "2026-05-01", nf_emitida_em: "2026-05-03", valor_faturado: null, measurement_id: null },
      ],
      medicoes: [{ id: "m2", contract_id: "c1", competencia: "MAI/2026", status: "aprovado", valor_liquido: 28000 }],
    });
    expect(mes(l, "2026-05")).toMatchObject({ nfValor: 28000, nfEstimado: 10000, considerado: 38000, fonte: "nf_estimada" });
  });

  test("ciclo sem NF não conta; medição em rascunho também não", () => {
    const l = linha({
      ciclos: [{ contract_id: "c1", front_id: "f1", competencia: "2026-06-01", nf_emitida_em: null, valor_faturado: 99, measurement_id: null }],
      medicoes: [{ id: "m3", contract_id: "c1", competencia: "JUN/2026", status: "rascunho", valor_liquido: 77777 }],
    });
    expect(mes(l, "2026-06")).toMatchObject({ considerado: 40000, fonte: "referencia" });
  });

  test("combustível do mês e % sobre o faturamento: R$ 6.800 de R$ 40.000 = 17%", () => {
    const l = linha({ combustivel: [{ contractId: "c1", data: "2026-03-20", valor: 5000 }, { contractId: "c1", data: "2026-03-28", valor: 1800 }, { contractId: "outro", data: "2026-03-28", valor: 900 }, { contractId: null, data: "2026-03-01", valor: 50 }] });
    expect(mes(l, "2026-03").combustivel).toBe(6800);
    expect(mes(l, "2026-03").pctCombustivel).toBeCloseTo(0.17, 6);
    expect(l.totalCombustivel).toBe(6800);
    expect(totaisPorMes([l], meses)[1]).toMatchObject({ considerado: 40000, combustivel: 6800 });
  });
});
