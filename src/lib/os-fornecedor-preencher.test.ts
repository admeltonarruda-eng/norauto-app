import { describe, expect, it } from "vitest";
import { complementosFornecedorOs, preencherFornecedorOs } from "./os-fornecedor-preencher";

const atual = { fornecedor: "Oficina", cnpj: "", telefone: "", condicao_pagamento: "", numero: "" };
const cadastro = { id: "1", tipo: "fornecedor" as const, nome: "Oficina", ativo: true, usos: 1, ultimo_uso: null, contato: "91999990000", cnpj: "11.222.333/0001-81", pagamento_condicao: "30 dias" };
describe("dados do fornecedor na O.S.", () => {
  it("salva os três campos faltantes no cadastro", () => {
    expect(complementosFornecedorOs({ ...atual, cnpj: cadastro.cnpj, telefone: "(91) 99999-0000", condicao_pagamento: " 30 dias " }, { ativo: true, cnpj: null, contato: null, pagamento_condicao: null })).toEqual({ cnpj: "11222333000181", contato: "(91) 99999-0000", pagamento_condicao: "30 dias" });
  });
  it("não substitui nenhum campo já cadastrado", () => {
    expect(complementosFornecedorOs({ ...atual, cnpj: cadastro.cnpj, telefone: "1133334444", condicao_pagamento: "À vista" }, cadastro)).toEqual({});
  });
  it("recusa CNPJ inválido e telefone sem DDD antes de salvar", () => {
    expect(() => complementosFornecedorOs({ ...atual, cnpj: "11222333000182" }, { ...cadastro, cnpj: null })).toThrow("CNPJ válido");
    expect(() => complementosFornecedorOs({ ...atual, telefone: "999990000" }, cadastro)).toThrow("DDD");
  });
  it("não salva dados em cadastro desativado ou com outro CNPJ", () => {
    expect(() => complementosFornecedorOs(atual, { ...cadastro, ativo: false })).toThrow("desativado");
    expect(() => complementosFornecedorOs({ ...atual, cnpj: "40.221.039/0002-34" }, cadastro)).toThrow("difere");
  });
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