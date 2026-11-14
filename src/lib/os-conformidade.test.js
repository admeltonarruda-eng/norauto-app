import { describe, expect, test } from "bun:test";
import { cnpjValido, corrigirGrafia, excedeAlcada, exigeAutorizacao, itemSemEvidencia, itensRedundantes, naturezaSugerida, orcamentoIncompleto, pendenciasConformidade, situacaoExecucao, statusPagamento } from "./os-conformidade";

const base = {
  natureza: "preventiva_locador", responsavel_pagamento: "locador", base_contratual: "Cláusula 8.2", local_execucao: "oficina_credenciada",
  autorizacao_por: null, autorizacao_em: null, temDocAutorizacao: false, limite_alcada: null, alcada_aprovado_por: null, totalAprovado: 844,
  aceite_parecer: "aprovado", aceite_obs: null, mecanico: "João", lider: "Pedro",
  itens: [{ codigo: "1.1", descricao: "Freio", resultado: "conforme", medicao: "pastilhas com 4 mm" }],
  orcamentosAprovados: [{ id: "o1", fornecedor: "Costa", garantia_pecas_dias: 90, garantia_servicos_dias: 90, temOc: true }],
  fiscal: [{ orcamento_id: "o1", nf_numero: "1234", nf_emissao: "2026-11-10", nf_valor: 844, pagamento_condicao: "28 dias", pagamento_vencimento: "2026-12-08" }],
  pecas: [{ descricao: "Pastilha", numero_serie: null, lote: "L2026" }],
};

describe("conformidade da O.S.", () => {
  test("O.S. completa não tem pendências", () => expect(pendenciasConformidade(base)).toEqual([]));
  test("'Feito' sem medição não é evidência", () => {
    expect(itemSemEvidencia({ resultado: "conforme", medicao: "" })).toBe(true);
    expect(itemSemEvidencia({ resultado: "nao_aplicavel", medicao: "" })).toBe(false);
    expect(pendenciasConformidade({ ...base, itens: [{ codigo: "1", descricao: "x", resultado: "conforme", medicao: "ok" }] })).toContain("resultado e medição em 1 item(ns) do checklist");
  });
  test("execução em estrutura do cliente exige autorização formal do locador", () => {
    expect(exigeAutorizacao("estrutura_cliente")).toBe(true);
    expect(exigeAutorizacao("oficina_credenciada")).toBe(false);
    expect(pendenciasConformidade({ ...base, local_execucao: "estrutura_cliente", autorizacao_por: "Ana", autorizacao_em: "2026-11-01" })).toContain("autorização formal do locador (nome, data e documento)");
    expect(pendenciasConformidade({ ...base, local_execucao: "estrutura_cliente", autorizacao_por: "Ana", autorizacao_em: "2026-11-01", temDocAutorizacao: true })).toEqual([]);
  });
  test("valor acima da alçada exige aprovação", () => {
    expect(excedeAlcada(5000.01, 5000)).toBe(true);
    expect(excedeAlcada(5000, 5000)).toBe(false);
    expect(pendenciasConformidade({ ...base, limite_alcada: 500 })).toContain("aprovação de alçada (valor acima do limite)");
  });
  test("fornecedor aprovado precisa de NF, pagamento e garantia declarada", () => {
    const p = pendenciasConformidade({ ...base, fiscal: [], orcamentosAprovados: [{ id: "o1", fornecedor: "Costa", garantia_pecas_dias: null, garantia_servicos_dias: null, temOc: true }] });
    expect(p).toContain("garantia de Costa");
    expect(p).toContain("nota fiscal de Costa");
    expect(p).toContain("condição e vencimento do pagamento de Costa");
    expect(pendenciasConformidade({ ...base, orcamentosAprovados: [{ id: "o1", fornecedor: "Costa", garantia_pecas_dias: 0, garantia_servicos_dias: null, temOc: true }] })).toEqual([]);
  });
  test("peça sem série nem lote fica pendente", () => {
    expect(pendenciasConformidade({ ...base, pecas: [{ descricao: "Filtro", numero_serie: " ", lote: null }] })).toContain("nº de série ou lote em 1 peça(s)");
  });
  test("aceite reprovado bloqueia e ressalva precisa de descrição", () => {
    expect(pendenciasConformidade({ ...base, aceite_parecer: "reprovado" })).toContain("serviço reprovado no aceite — refazer antes de concluir");
    expect(pendenciasConformidade({ ...base, aceite_parecer: "aprovado_ressalva", aceite_obs: "curto" })).toContain("descrição da ressalva do aceite");
  });
  test("item não conforme impede aceite sem restrição", () => {
    const itens = [{ codigo: "1", descricao: "Freio", resultado: "nao_conforme", medicao: "disco abaixo do mínimo" }];
    expect(pendenciasConformidade({ ...base, itens })).toContain("item não conforme no checklist — aceite só com ressalva");
    expect(pendenciasConformidade({ ...base, itens, aceite_parecer: "aprovado_ressalva", aceite_obs: "trocar disco na próxima parada" })).toEqual([]);
  });
  test("mecânico e líder obrigatórios", () => {
    expect(pendenciasConformidade({ ...base, mecanico: "", lider: null })).toEqual(["mecânico executor", "líder de oficina"]);
  });
  test("natureza sugerida pela causa", () => {
    expect(naturezaSugerida({ tipo: "preventiva" })).toBe("preventiva_locador");
    expect(naturezaSugerida({ tipo: "corretiva", causa: "acidente" })).toBe("sinistro");
    expect(naturezaSugerida({ tipo: "corretiva", causa: "mau_uso" })).toBe("mau_uso");
    expect(naturezaSugerida({ tipo: "corretiva", causa: "falha" })).toBe("corretiva_uso");
  });
  test("grafia técnica corrigida mantendo maiúsculas", () => {
    expect(corrigirGrafia("VERIFIÇÃO DO SISTEMA DE FERIO E PARTILHAS")).toBe("VERIFICAÇÃO DO SISTEMA DE FREIO E PASTILHAS");
    expect(corrigirGrafia("LUBRIFIÇÃO DOS CADANS, OLÉO SITÉTICO")).toBe("LUBRIFICAÇÃO DOS CARDANS, ÓLEO SINTÉTICO");
    expect(corrigirGrafia("NORALTO RENT A CAR")).toBe("NORAUTO RENT A CAR");
    expect(corrigirGrafia("NOMINAL RENT A CAR")).toBe("NORAUTO RENT A CAR");
    expect(corrigirGrafia("óleo do freio")).toBe("óleo do freio");
  });
  test("itens redundantes detectados", () => {
    const itens = [{ id: "1", descricao: "Troca dos filtros e óleo" }, { id: "2", descricao: "Substituição de óleo do motor e filtros" }, { id: "3", descricao: "Verificar sistema de freio" }];
    const r = itensRedundantes(itens);
    expect(r.length).toBe(1);
    expect(r[0].map((x) => x.id)).toEqual(["1", "2"]);
  });
  test("mapa de cotação não aceita '—'", () => {
    expect(orcamentoIncompleto({ numero: "", cnpj: "11.222.333/0001-81", telefone: "(91) 99999-0000", data_orcamento: "2026-11-01" })).toEqual(["nº do orçamento"]);
    expect(orcamentoIncompleto({ numero: "12", cnpj: "11.222.333/0001-00", telefone: "9999", data_orcamento: null })).toEqual(["CNPJ válido", "telefone com DDD", "data"]);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
  });
  test("situação da execução sem contradição", () => {
    expect(situacaoExecucao({ status: "em_execucao", concluida_em: null }, [])).toBe("Execução concluída — aguardando encerramento");
    expect(situacaoExecucao({ status: "em_execucao", concluida_em: null }, ["x"])).toBe("Em execução — 1 pendência(s) para encerrar");
  });
  test("status do pagamento", () => {
    expect(statusPagamento(null, "2026-11-14")).toBe("sem_nf");
    expect(statusPagamento({ nf_numero: "1", pagamento_data: null, pagamento_vencimento: "2026-11-01" }, "2026-11-14")).toBe("vencido");
    expect(statusPagamento({ nf_numero: "1", pagamento_data: "2026-11-02", pagamento_vencimento: "2026-11-01" }, "2026-11-14")).toBe("pago");
  });
});
