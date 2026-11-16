// Conferência da nota fiscal (produto ou serviço) de um fornecedor da O.S. contra a OC aprovada.
// Regra objetiva e testada; a IA só lê o documento.
export type TipoNf = "produto" | "servico";
export type NfLida = {
  tipo: TipoNf | null; numero: string | null; serie: string | null; emissao: string | null; chave: string | null;
  emitente: string | null; cnpj_emitente: string | null; valor_total: number | null; valor_produtos: number | null; valor_servicos: number | null;
  vencimento: string | null; condicao_pagamento: string | null;
};
export type OcRef = { fornecedor: string; cnpj: string | null; valor_pecas: number; valor_servicos: number; valor_total: number };
export type Achado = { nivel: "ok" | "alerta" | "erro"; texto: string };

const dig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Valor que a nota deve ter: NF de produto = peças da OC, de serviço = mão de obra, sem tipo = total. Quando a OC só tem um tipo, o total. */
export function valorEsperado(tipo: TipoNf | null, oc: OcRef): number {
  if (tipo === "produto" && oc.valor_servicos > 0) return oc.valor_pecas;
  if (tipo === "servico" && oc.valor_pecas > 0) return oc.valor_servicos;
  return oc.valor_total;
}

export function conferirNf(nf: NfLida, tipo: TipoNf, oc: OcRef, tolerancia = 0.01): Achado[] {
  const out: Achado[] = [];
  if (nf.tipo && nf.tipo !== tipo) out.push({ nivel: "alerta", texto: `O documento parece ser nota de ${nf.tipo === "produto" ? "produto" : "serviço"}, não de ${tipo === "produto" ? "produto" : "serviço"}.` });
  const esp = valorEsperado(tipo, oc);
  if (nf.valor_total == null) out.push({ nivel: "erro", texto: "Valor total não encontrado na nota." });
  else {
    const d = Math.round((nf.valor_total - esp) * 100) / 100;
    const notaUnica = esp !== oc.valor_total && Math.abs(nf.valor_total - oc.valor_total) <= tolerancia;
    if (Math.abs(d) <= tolerancia) out.push({ nivel: "ok", texto: `Valor confere com a OC (${brl(esp)}).` });
    else if (notaUnica) out.push({ nivel: "ok", texto: `Nota única com o valor total da OC (${brl(oc.valor_total)}: peças ${brl(oc.valor_pecas)} + serviços ${brl(oc.valor_servicos)}).` });
    else out.push({ nivel: "erro", texto: `Valor da nota ${brl(nf.valor_total)} difere da OC (${brl(esp)}) em ${brl(d)}.` });
  }
  const c1 = dig(nf.cnpj_emitente), c2 = dig(oc.cnpj);
  if (c1 && c2) out.push(c1 === c2 ? { nivel: "ok", texto: "CNPJ do emitente confere com o fornecedor." } : { nivel: "erro", texto: `CNPJ do emitente (${nf.cnpj_emitente}) diferente do fornecedor da OC (${oc.cnpj}).` });
  else if (!c1) out.push({ nivel: "alerta", texto: "CNPJ do emitente não encontrado na nota." });
  if (tipo === "produto") {
    const ch = dig(nf.chave);
    if (!ch) out.push({ nivel: "alerta", texto: "Chave de acesso da NF-e não encontrada." });
    else if (ch.length !== 44) out.push({ nivel: "erro", texto: "Chave de acesso não tem 44 dígitos." });
  }
  if (!nf.numero) out.push({ nivel: "alerta", texto: "Número da nota não encontrado." });
  if (!nf.emissao) out.push({ nivel: "alerta", texto: "Data de emissão não encontrada." });
  return out;
}
