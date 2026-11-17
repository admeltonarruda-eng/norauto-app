import { describe, expect, test } from "bun:test";
import { conferirNf, valorEsperado } from "./nf-os";
const oc = { fornecedor: "X", cnpj: "12.345.678/0001-90", valor_pecas: 898, valor_servicos: 300, valor_total: 1150 };
const nf = { tipo: "produto", numero: "1", serie: "1", emissao: "2026-11-10", chave: "1".repeat(44), emitente: "X", cnpj_emitente: "12345678000190", valor_total: 898, valor_produtos: 898, valor_servicos: null, vencimento: null, condicao_pagamento: null };
describe("NF da O.S.", () => {
  test("produto compara com peças, serviço com mão de obra", () => {
    expect(valorEsperado("produto", oc)).toBe(898);
    expect(valorEsperado("servico", oc)).toBe(300);
    expect(valorEsperado("servico", { ...oc, valor_pecas: 0, valor_total: 300 })).toBe(300);
  });
  test("valor igual confere", () => expect(conferirNf(nf, "produto", oc).some((a) => a.nivel === "erro")).toBe(false));
  test("valor diferente é erro", () => expect(conferirNf({ ...nf, valor_total: 900 }, "produto", oc).some((a) => a.nivel === "erro" && a.texto.includes("difere"))).toBe(true));
  test("nota única de serviço com o total da OC confere", () => {
    const a = conferirNf({ ...nf, tipo: "servico", chave: null, valor_total: 1150 }, "servico", oc);
    expect(a.some((i) => i.nivel === "erro")).toBe(false);
    expect(a.some((i) => i.texto.includes("Nota única"))).toBe(true);
  });
  test("serviço com valor que não é nem mão de obra nem total é erro", () => expect(conferirNf({ ...nf, tipo: "servico", valor_total: 1000 }, "servico", oc).some((a) => a.nivel === "erro")).toBe(true));
  test("CNPJ diferente é erro", () => expect(conferirNf({ ...nf, cnpj_emitente: "99999999000199" }, "produto", oc).some((a) => a.nivel === "erro" && a.texto.includes("CNPJ"))).toBe(true));
});

import { custoFinalOs, custoFornecedor, mesmoFornecedor, padraoEmissao, pendenciaCusto, tipoSugerido, vagaDaNota } from "./nf-os";
import { pendenciasConformidade } from "./os-conformidade";
describe("lançamento automático e custo final da O.S.", () => {
  test("nota única de serviço com o total da OC valida o custo final", () => {
    const f = { nf_numero: "474", nf_valor: 1150, nf_tipo: "servico" };
    expect(custoFornecedor(oc, f).status).toBe("confere");
    const c = custoFinalOs([{ fornecedor: "X", oc, fiscal: f }]);
    expect(c.validado).toBe(true);
    expect(c.totalNf).toBe(1150);
  });
  test("NF de produto + NFS de serviço somam o custo final", () => {
    const f = { nf_numero: "10", nf_valor: 898, nf_tipo: "produto" };
    expect(vagaDaNota(f, "servico", oc)).toBe(2);
    expect(vagaDaNota(f, "produto", oc)).toBe(1);
    const ambas = { ...f, nf2_numero: "474", nf2_valor: 300, nf2_tipo: "servico" };
    expect(custoFornecedor(oc, ambas)).toMatchObject({ nf: 1198, status: "divergente" });
    expect(custoFornecedor({ ...oc, valor_total: 1198 }, ambas).status).toBe("confere");
    expect(padraoEmissao(ambas, oc)).toBe("separada");
  });
  test("nota com o total da OC sempre substitui a principal", () => expect(vagaDaNota({ nf_numero: "1", nf_valor: 1150, nf_tipo: "produto" }, "servico", oc)).toBe(1));
  test("diferença sem justificativa bloqueia; com justificativa passa", () => {
    const f = { nf_numero: "1", nf_valor: 1100, nf_tipo: "servico" };
    expect(pendenciaCusto("X", oc, f)).toBe("custo final de X (NF R$ 1.100,00 × OC R$ 1.150,00 — justifique a diferença)");
    expect(pendenciaCusto("X", oc, { ...f, custo_justificativa: "Desconto à vista concedido" })).toBeNull();
    expect(custoFinalOs([{ fornecedor: "X", oc, fiscal: f }]).validado).toBe(false);
  });
  test("sem nota o custo final não é validado", () => expect(custoFinalOs([{ fornecedor: "X", oc, fiscal: null }])).toMatchObject({ validado: false, semNf: 1 }));
  test("aprende o hábito: nota única de serviço sugere serviço na próxima", () => {
    expect(padraoEmissao({ nf_numero: "474", nf_valor: 1150, nf_tipo: "servico" }, oc)).toBe("unica_servico");
    expect(tipoSugerido({ nf_padrao: "unica_servico" }, null, oc)).toBe("servico");
    expect(tipoSugerido(null, { nf_numero: "1", nf_valor: 898, nf_tipo: "produto" }, oc)).toBe("servico");
  });
  test("CNPJ só é aprendido para o mesmo fornecedor", () => {
    expect(mesmoFornecedor("AUTOMECÂNICA COSTA LTDA", "Automecanica Costa ME")).toBe(true);
    expect(mesmoFornecedor("NOMINAL RENT A CAR", "NORAUTO OFICINA")).toBe(false);
  });
  test("conclusão da O.S. exige custo final conferido", () => {
    const base = { natureza: "preventiva_locador", responsavel_pagamento: "locador", base_contratual: "Cl 8", local_execucao: "oficina_credenciada", autorizacao_por: null, autorizacao_em: null,
      temDocAutorizacao: false, limite_alcada: null, alcada_aprovado_por: null, totalAprovado: 1150, aceite_parecer: "aprovado", aceite_obs: null, mecanico: "A", lider: "B",
      itens: [], pecas: [], orcamentosAprovados: [{ id: "o1", fornecedor: "X", garantia_pecas_dias: 90, garantia_servicos_dias: 90, temOc: true, oc }],
      fiscal: [{ orcamento_id: "o1", nf_numero: "474", nf_emissao: "2026-11-16", nf_valor: 1100, pagamento_condicao: "30 dias", pagamento_vencimento: "2026-12-16" }] };
    expect(pendenciasConformidade(base)).toEqual(["custo final de X (NF R$ 1.100,00 × OC R$ 1.150,00 — justifique a diferença)"]);
    expect(pendenciasConformidade({ ...base, fiscal: [{ ...base.fiscal[0], nf_valor: 1150 }] })).toEqual([]);
  });
});
