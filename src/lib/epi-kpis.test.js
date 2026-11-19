import { describe, expect, it } from "vitest";
import { fichaCompleta, kpisPerformanceEpi } from "./epi";
import { acharColaborador, compararCadastro } from "./epi-ficha-importada";

const hoje = "2026-11-17";
const bota = { id: "bota", categoria: "epi", nome: "Botina", ca_numero: "1", ca_validade: "2027-06-30", troca_dias: 180, qtd_padrao: 1, tamanho_tipo: "calcado", estoque_minimo: 0, ativo: true };
const ent = (o) => ({ id: "e", colaborador_id: "c1", item_id: "bota", filial_id: "f", categoria: "epi", item_nome: "Botina", ca_numero: "1", quantidade: 1, tamanho: "41", entregue_em: "2026-06-01", motivo: "primeira", troca_prevista: "2026-11-28", devolvido_em: null, created_at: "2026-06-01T10:00:00Z", origem: "sistema", anulada_em: null, ...o });
const colab = (o) => ({ id: "c1", ativo: true, nome: "Anderson da Costa Nascimento", cpf: "62947494253", funcao: "Motorista", matricula: "10015", admissao: "2024-01-02", ...o });

describe("ficha completa", () => {
  it("exige CPF de 11 dígitos, função, matrícula e admissão", () => {
    expect(fichaCompleta(colab({}))).toBe(true);
    expect(fichaCompleta(colab({ cpf: "6294749425" }))).toBe(false);
    expect(fichaCompleta(colab({ admissao: null }))).toBe(false);
  });
});

describe("liga a ficha ao cadastro", () => {
  it("acha pelo CPF mesmo com pontuação", () => {
    expect(acharColaborador({ nome: "ANDERSON NASCIMENTO", cpf: "629.474.942-53", matricula: null }, [colab({})])).toEqual({ id: "c1", por: "cpf" });
  });
  it("completa só campo vazio e aponta divergência sem sobrescrever", () => {
    const r = compararCadastro({ nome: "ANDERSON DA COSTA NASCIMENTO", cpf: "629.474.942-53", funcao: "MOTORISTA DE ÔNIBUS", matricula: "010015", admissao: "2024-01-02" }, colab({ funcao: null }));
    expect(Object.fromEntries(r.map((x) => [x.campo, x.situacao]))).toEqual({ nome: "igual", cpf: "igual", funcao: "completar", matricula: "igual", admissao: "igual" });
    expect(compararCadastro({ nome: "X", cpf: "11111111111", funcao: null, matricula: null, admissao: null }, colab({})).find((x) => x.campo === "cpf").situacao).toBe("diverge");
  });
});

describe("KPIs de performance", () => {
  it("calcula percentuais e prazo médio de assinatura", () => {
    const k = kpisPerformanceEpi({
      colaboradores: [colab({}), colab({ id: "c2", cpf: null }), colab({ id: "c3", ativo: false })],
      entregas: [ent({ id: "a" }), ent({ id: "b", colaborador_id: "c2", troca_prevista: "2026-10-01" }), ent({ id: "p", colaborador_id: "c2", item_id: "luva", origem: "ficha_papel", ficha_importada_id: "f1", troca_prevista: null })],
      assinaturas: [{ id: "s", colaborador_id: "c1", entregas: ["a"], expira_em: "2026-06-10T00:00:00Z", criado_em: "2026-06-01", assinado_em: "2026-06-04T10:00:00Z", revogado_em: null }],
      itens: [bota], hoje,
    });
    expect(k.ativos).toBe(2);
    expect(k.cadastroCompletoPct).toBe(50);
    expect(k.coberturaEpiPct).toBe(100);
    expect(k.assinadasPct).toBe(66.7);
    expect(k.trocasEmDiaPct).toBe(50);
    expect(k.diasMedioAssinatura).toBe(3);
    expect(k.fichasDigitalizadas).toBe(1);
  });
});

import { kpisPorFilial } from "./epi";
describe("KPIs por filial", () => {
  it("cada colaborador conta só na sua filial", () => {
    const r = kpisPorFilial({
      colaboradores: [colab({ filial_id: "A" }), colab({ id: "c2", cpf: null, filial_id: "B" })],
      entregas: [ent({ id: "a" })], assinaturas: [], itens: [bota], hoje,
    });
    const m = Object.fromEntries(r.map((g) => [g.filial, g.kpis]));
    expect(m.A.cadastroCompletoPct).toBe(100);
    expect(m.A.coberturaEpiPct).toBe(100);
    expect(m.B.cadastroCompletoPct).toBe(0);
    expect(m.B.coberturaEpiPct).toBe(0);
  });
});
