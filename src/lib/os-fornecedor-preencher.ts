import { chaveNome, type CadastroOs } from "./os-cadastros";
import { cnpjValido } from "./os-conformidade";

type Dados = { fornecedor: string; cnpj: string; telefone: string; condicao_pagamento: string };
type Historico = { fornecedor: string; cnpj: string | null; telefone: string | null; condicao_pagamento: string | null };
const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const telefoneValido = (v: string | null | undefined) => [10, 11].includes(digitos(v).length);

/** Só complementa identificação/contato; número, datas e valores pertencem ao orçamento atual. */
export function preencherFornecedorOs<T extends Dados>(atual: T, cadastros: CadastroOs[], historico: Historico[]): T {
  const nome = chaveNome(atual.fornecedor);
  if (!nome || cadastros.some((c) => c.tipo === "fornecedor" && !c.ativo && chaveNome(c.nome) === nome)) return atual;
  const cadastro = cadastros.find((c) => c.tipo === "fornecedor" && c.ativo && chaveNome(c.nome) === nome);
  const candidatos = historico.filter((h) => chaveNome(h.fornecedor) === nome);
  const cnpjs = new Set([cadastro?.cnpj, ...candidatos.map((h) => h.cnpj)].filter((c) => cnpjValido(c)).map(digitos));
  const identidade = cnpjValido(atual.cnpj) ? digitos(atual.cnpj) : cnpjValido(cadastro?.cnpj) ? digitos(cadastro?.cnpj) : cnpjs.size === 1 ? [...cnpjs][0] : null;
  if (!identidade) return atual;
  const cadastroCompativel = cadastro && (!cadastro.cnpj || digitos(cadastro.cnpj) === identidade) ? cadastro : null;
  const mesmos = candidatos.filter((h) => digitos(h.cnpj) === identidade);
  return {
    ...atual,
    cnpj: atual.cnpj.trim() ? atual.cnpj : identidade,
    telefone: atual.telefone.trim() ? atual.telefone : telefoneValido(cadastroCompativel?.contato) ? cadastroCompativel?.contato ?? "" : mesmos.find((h) => telefoneValido(h.telefone))?.telefone ?? "",
    condicao_pagamento: atual.condicao_pagamento.trim() ? atual.condicao_pagamento : cadastroCompativel?.pagamento_condicao || mesmos.find((h) => h.condicao_pagamento?.trim())?.condicao_pagamento || "",
  };
}