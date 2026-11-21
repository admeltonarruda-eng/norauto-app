import { describe, expect, test } from "bun:test";
import { acharContrato, acharMedicao, bmJaLancado, competenciaDoBmm, falhasPendentes, situacaoLinha } from "./bm-lote";

const c = (id, numero, cnpj) => ({ id, numero_contrato: numero, cod_sap: null, cnpj, contratada: null });
const m = (id, competencia, status = "rascunho", contract_id = "c1") => ({ id, contract_id, competencia, status, periodo_fim: "2026-11-30" });

describe("importação de BM — casos que bloqueiam ou liberam o lançamento", () => {
  test("sem mês de execução, a competência vem da data final do período", () =>
    expect(competenciaDoBmm({ mesExecucao: "", periodoInicio: "2026-11-01", periodoFim: "2026-11-30" })).toBe("NOV/2026"));
  test("sem mês e sem período, não inventa competência", () =>
    expect(competenciaDoBmm({ mesExecucao: "", periodoInicio: null, periodoFim: null })).toBeNull());
  test("boletim sem número acha o contrato pelo CNPJ quando só um contrato tem esse CNPJ", () =>
    expect(acharContrato({ numeroContrato: "", cnpj: "11.222.333/0001-44" }, [c("c1", "CTR001.2026", "11222333000144"), c("c2", "CTR002.2026", "99")]).contrato?.id).toBe("c1"));
  test("boletim sem número e CNPJ repetido não escolhe contrato sozinho", () =>
    expect(acharContrato({ numeroContrato: "", cnpj: "11222333000144" }, [c("c1", "A", "11222333000144"), c("c2", "B", "11222333000144")]).contrato).toBeNull());
  test("duas medições do mesmo mês pedem escolha", () =>
    expect(acharMedicao("c1", "NOV/2026", [m("a", "NOV/2026"), m("b", "nov/2026")]).medicao).toBeNull());
  test("medição de outro contrato não é usada", () =>
    expect(acharMedicao("c1", "NOV/2026", [m("a", "NOV/2026", "rascunho", "c2")]).medicao).toBeNull());
  test("sem mês identificado, não acha medição", () =>
    expect(acharMedicao("c1", null, [m("a", "NOV/2026")]).medicao).toBeNull());
  test("medição aprovada não recebe BM", () =>
    expect(situacaoLinha({ medicao: m("a", "NOV/2026", "aprovado"), criticas: 0 }).pronto).toBe(false));
  test("medição em validação do fiscal ainda recebe BM", () =>
    expect(situacaoLinha({ medicao: m("a", "NOV/2026", "em_validacao_fiscal"), criticas: 0 }).pronto).toBe(true));
  test("uma divergência crítica já impede o lançamento", () =>
    expect(situacaoLinha({ medicao: m("a", "NOV/2026"), criticas: 1 }).pronto).toBe(false));
  test("sem medição escolhida, nada conta como já lançado", () =>
    expect(bmJaLancado({ sha: "abc", bmNumero: "1", measurementId: null }, [{ arquivo_sha256: "abc", measurement_id: null, bm_numero: "1" }])).toBe(false));
  test("BM 01 e BM 1 são o mesmo número", () =>
    expect(bmJaLancado({ sha: "x", bmNumero: "01", measurementId: "m1" }, [{ arquivo_sha256: "y", measurement_id: "m1", bm_numero: "1" }])).toBe(true));
  test("falhas de arquivos diferentes aparecem separadas, a mais recente primeiro", () => {
    const e = (sha, acao, at) => ({ created_at: at, acao, arquivo_sha256: sha, arquivo_nome: sha, contract_id: null, competencia: null, detalhe: null });
    expect(falhasPendentes([e("a", "falhou", "2026-11-01"), e("b", "falhou", "2026-11-02")]).map((x) => x.arquivo_sha256)).toEqual(["b", "a"]);
  });
});
