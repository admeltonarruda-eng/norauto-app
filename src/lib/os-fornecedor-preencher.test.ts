import { describe, expect, it } from "vitest";
import { preencherFornecedorOs } from "./os-fornecedor-preencher";

const atual = { fornecedor: "Oficina", cnpj: "", telefone: "", condicao_pagamento: "", numero: "" };
const cadastro = { id: "1", tipo: "fornecedor" as const, nome: "Oficina", ativo: true, usos: 1, ultimo_uso: null, contato: "91999990000", cnpj: "11.222.333/0001-81", pagamento_condicao: "30 dias" };
describe("dados do fornecedor na O.S.", () => {
  it("preenche CNPJ, telefone e pagamento salvos sem inventar número", () => {
    expect(preencherFornecedorOs(atual, [cadastro], [])).toEqual({ ...atual, cnpj: "11222333000181", telefone: "91999990000", condicao_pagamento: "30 dias" });
  });
  it("preserva dados preenchidos", () => {
    const r = { ...atual, cnpj: cadastro.cnpj, telefone: "1133334444", condicao_pagamento: "À vista" };
    expect(preencherFornecedorOs(r, [cadastro], [])).toEqual(r);
  });
  it("recupera o contato pelo histórico do mesmo nome e CNPJ", () => {
    expect(preencherFornecedorOs(atual, [], [{ fornecedor: "OFICINA", cnpj: cadastro.cnpj, telefone: "1133334444", condicao_pagamento: "À vista" }]).telefone).toBe("1133334444");
  });
  it("não utiliza cadastro desativado", () => {
    expect(preencherFornecedorOs(atual, [{ ...cadastro, ativo: false }], [])).toEqual(atual);
  });
  it("não mistura fornecedores homônimos com CNPJs diferentes", () => {
    const h = [cadastro.cnpj, "40.221.039/0002-34"].map((cnpj) => ({ fornecedor: "Oficina", cnpj, telefone: "1133334444", condicao_pagamento: "30 dias" }));
    expect(preencherFornecedorOs(atual, [], h)).toEqual(atual);
  });
});