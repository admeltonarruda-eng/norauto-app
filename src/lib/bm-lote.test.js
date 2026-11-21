import { describe, expect, test } from "bun:test";
import { acharContrato, acharMedicao, bmJaLancado, falhasPendentes, competenciaDoBmm, situacaoLinha } from "./bm-lote";

const contratos = [
  { id: "chib", numero_contrato: "CTR038.2024", cod_sap: null, cnpj: "84.098.383/0010-63", contratada: "Chibatão" },
  { id: "a", numero_contrato: "10/2025", cod_sap: null, cnpj: "11.111.111/0001-11", contratada: "A" },
  { id: "b", numero_contrato: "10.2025", cod_sap: null, cnpj: "22.222.222/0001-22", contratada: "B" },
];

describe("importação de BMs em lote", () => {
  test("mês do boletim vira a competência da medição", () => {
    expect(competenciaDoBmm({ mesExecucao: "OUTUBRO", periodoInicio: "2026-10-01", periodoFim: "2026-10-31" })).toBe("OUT/2026");
    expect(competenciaDoBmm({ mesExecucao: "", periodoInicio: null, periodoFim: "2026-03-15" })).toBe("MAR/2026");
  });
  test("acha o contrato pelo número mesmo escrito diferente (38/2024 = CTR038.2024)", () => {
    expect(acharContrato({ numeroContrato: "38/2024", cnpj: "83.368.837/0001-15" }, contratos).contrato?.id).toBe("chib");
  });
  test("número repetido é resolvido pelo CNPJ; sem CNPJ, pede escolha", () => {
    expect(acharContrato({ numeroContrato: "10/2025", cnpj: "22.222.222/0001-22" }, contratos).contrato?.id).toBe("b");
    expect(acharContrato({ numeroContrato: "10/2025", cnpj: "" }, contratos).contrato).toBeNull();
  });
  test("contrato não cadastrado não é inventado", () => {
    expect(acharContrato({ numeroContrato: "999/2030", cnpj: "" }, contratos).contrato).toBeNull();
  });
  test("acha a medição do mês e ignora rejeitadas", () => {
    const meds = [
      { id: "m1", contract_id: "chib", competencia: "OUT/2026", status: "rejeitado", periodo_fim: "2026-10-15" },
      { id: "m2", contract_id: "chib", competencia: "OUT/2026", status: "rascunho", periodo_fim: "2026-10-15" },
    ];
    expect(acharMedicao("chib", "OUT/2026", meds).medicao?.id).toBe("m2");
    expect(acharMedicao("chib", "NOV/2026", meds).medicao).toBeNull();
  });
  test("só lança em medição ainda editável e sem divergência crítica", () => {
    const m = { id: "m", contract_id: "c", competencia: "OUT/2026", status: "rascunho", periodo_fim: "2026-10-15" };
    expect(situacaoLinha({ medicao: m, criticas: 0 }).pronto).toBe(true);
    expect(situacaoLinha({ medicao: m, criticas: 1 }).pronto).toBe(false);
    expect(situacaoLinha({ medicao: { ...m, status: "aprovado" }, criticas: 0 }).pronto).toBe(false);
    expect(situacaoLinha({ medicao: null, criticas: 0 }).pronto).toBe(false);
  });
});

describe("duplicidade de BM no lote", () => {
  const lanc = [{ arquivo_sha256: "abc", measurement_id: "m1", bm_numero: "03/2026" }];
  test("mesmo arquivo na mesma medição é duplicata", () => expect(bmJaLancado({ sha: "abc", bmNumero: null, measurementId: "m1" }, lanc)).toBe(true));
  test("mesmo número de BM na mesma medição é duplicata", () => expect(bmJaLancado({ sha: "zzz", bmNumero: "3/2026", measurementId: "m1" }, lanc)).toBe(true));
  test("outra medição não é duplicata", () => expect(bmJaLancado({ sha: "abc", bmNumero: "03/2026", measurementId: "m2" }, lanc)).toBe(false));
  test("duplicata nunca fica pronta", () => expect(situacaoLinha({ medicao: { id: "m1", contract_id: "c", competencia: "OUT/2026", status: "rascunho", periodo_fim: "2026-10-15" }, criticas: 0, jaImportado: true }).pronto).toBe(false));
});

describe("falhas pendentes para reprocessar", () => {
  const e = (sha, acao, t) => ({ created_at: t, acao, arquivo_sha256: sha, arquivo_nome: sha, contract_id: null, competencia: null, detalhe: null });
  test("último evento falhou e nunca lançado = pendente", () => expect(falhasPendentes([e("a", "identificado", "1"), e("a", "falhou", "2")]).length).toBe(1));
  test("já lançado nunca volta a pendente", () => expect(falhasPendentes([e("a", "lancado", "1"), e("a", "falhou", "2")]).length).toBe(0));
  test("falha seguida de nova conferência não é pendente", () => expect(falhasPendentes([e("a", "falhou", "1"), e("a", "conferido", "2")]).length).toBe(0));
});
