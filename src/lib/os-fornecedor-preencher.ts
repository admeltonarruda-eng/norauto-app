import { chaveNome, type CadastroOs } from "./os-cadastros";
import { cnpjValido } from "./os-conformidade";

type Dados = { fornecedor: string; cnpj: string; telefone: string; condicao_pagamento: string };
type Historico = { fornecedor: string; cnpj: string | null; telefone: string | null; condicao_pagamento: string | null };
const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const telefoneValido = (v: string | null | undefined) => [10, 11].includes(digitos(v).length);

/** Complementos do cadastro: jamais substitui um dado existente. */
export function complementosFornecedorOs(atual: Dados, cadastro: Pick<CadastroOs, "ativo" | "cnpj" | "contato" | "pagamento_condicao">) {
  if (!cadastro.ativo) throw new Error("Fornecedor desativado: reative-o no cadastro antes de salvar dados.");
  if (atual.cnpj.trim() && !cnpjValido(atual.cnpj)) throw new Error("Informe um CNPJ válido.");
  if (atual.telefone.trim() && !telefoneValido(atual.telefone)) throw new Error("Informe telefone com DDD (10 ou 11 dígitos).");
  if (cadastro.cnpj?.trim() && atual.cnpj.trim() && digitos(cadastro.cnpj) !== digitos(atual.cnpj)) throw new Error("O CNPJ informado difere do cadastro deste fornecedor. Confira o fornecedor selecionado.");
  const dados: { cnpj?: string; contato?: string; pagamento_condicao?: string } = {};
  if (!cadastro.cnpj?.trim() && atual.cnpj.trim()) dados.cnpj = digitos(atual.cnpj);
  if (!cadastro.contato?.trim() && atual.telefone.trim()) dados.contato = atual.telefone.trim();
  if (!cadastro.pagamento_condicao?.trim() && atual.condicao_pagamento.trim()) dados.pagamento_condicao = atual.condicao_pagamento.trim();
  return dados;
}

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