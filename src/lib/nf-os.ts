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

// ---------- Lançamento automático, custo final e aprendizado por fornecedor ----------
export type NotaFiscalSalva = {
  nf_numero: string | null; nf_valor: number | null; nf_tipo?: string | null;
  nf2_numero?: string | null; nf2_valor?: number | null; nf2_tipo?: string | null; custo_justificativa?: string | null;
};
export type PadraoNf = "produto" | "servico" | "unica_produto" | "unica_servico" | "separada";
export type PerfilFornecedor = {
  cnpj: string | null; nf_padrao: PadraoNf | null; pagamento_condicao: string | null;
  garantia_pecas_dias: number | null; garantia_servicos_dias: number | null; garantia_km: number | null; nf_lidas: number; nf_conferidas: number;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const temNf = (f: NotaFiscalSalva | null | undefined) => !!f && (f.nf_numero ?? "").trim() !== "" && f.nf_valor != null;

/**
 * Onde gravar a nota lida: 1 = nota principal (substitui), 2 = nota complementar.
 * Vai para a 2 só quando já há uma nota de outro tipo que não cobre sozinha o total da OC (produto + serviço separados).
 */
export function vagaDaNota(f: NotaFiscalSalva | null | undefined, tipo: TipoNf, oc: OcRef, tolerancia = 0.011): 1 | 2 {
  if (!temNf(f)) return 1;
  if (f!.nf_tipo && f!.nf_tipo === tipo) return 1;
  if (Math.abs((f!.nf_valor ?? 0) - oc.valor_total) <= tolerancia) return 1;
  return 2;
}

/** Soma das notas do fornecedor (principal + complementar). */
export const totalNotas = (f: NotaFiscalSalva | null | undefined) => (f?.nf_valor == null ? null : r2(Number(f.nf_valor) + Number(f.nf2_valor ?? 0)));

export type StatusCusto = "sem_nf" | "confere" | "justificado" | "divergente";
/** Custo de um fornecedor: notas × valor da OC. Diferença só passa com justificativa (10+ letras) — igual ao banco na conclusão. */
export function custoFornecedor(oc: OcRef, f: NotaFiscalSalva | null | undefined, tolerancia = 0.011) {
  const nf = temNf(f) ? totalNotas(f) : null;
  const diferenca = nf == null ? null : r2(nf - oc.valor_total);
  const status: StatusCusto = nf == null ? "sem_nf" : Math.abs(diferenca!) <= tolerancia ? "confere"
    : (f?.custo_justificativa ?? "").trim().length >= 10 ? "justificado" : "divergente";
  return { oc: r2(oc.valor_total), nf, diferenca, status };
}

/** Custo final da O.S.: validado quando todos os fornecedores têm nota e o valor confere (ou a diferença foi justificada). */
export function custoFinalOs(linhas: { fornecedor: string; oc: OcRef; fiscal: NotaFiscalSalva | null | undefined }[]) {
  const porFornecedor = linhas.map((l) => ({ fornecedor: l.fornecedor, ...custoFornecedor(l.oc, l.fiscal) }));
  const totalOc = r2(porFornecedor.reduce((s, x) => s + x.oc, 0));
  const totalNf = r2(porFornecedor.reduce((s, x) => s + (x.nf ?? 0), 0));
  const semNf = porFornecedor.filter((x) => x.status === "sem_nf").length;
  const divergentes = porFornecedor.filter((x) => x.status === "divergente").length;
  return { porFornecedor, totalOc, totalNf, diferenca: r2(totalNf - totalOc), semNf, divergentes, validado: porFornecedor.length > 0 && semNf === 0 && divergentes === 0 };
}

/** Texto de pendência (o mesmo do banco ao concluir). */
export function pendenciaCusto(fornecedor: string, oc: OcRef, f: NotaFiscalSalva | null | undefined): string | null {
  const c = custoFornecedor(oc, f);
  if (c.status !== "divergente") return null;
  const v = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `custo final de ${fornecedor} (NF R$ ${v(c.nf!)} × OC R$ ${v(c.oc)} — justifique a diferença)`;
}

/** Como o fornecedor emitiu as notas desta OC — vira o padrão aprendido para as próximas. */
export function padraoEmissao(f: NotaFiscalSalva | null | undefined, oc: OcRef): PadraoNf | null {
  if (!temNf(f)) return null;
  if (f!.nf2_valor != null && (f!.nf2_numero ?? "").trim()) return "separada";
  const tipo = (f!.nf_tipo as TipoNf | null) ?? null;
  if (!tipo) return null;
  const mista = oc.valor_pecas > 0 && oc.valor_servicos > 0;
  if (mista && Math.abs((f!.nf_valor ?? 0) - oc.valor_total) <= 0.011) return tipo === "servico" ? "unica_servico" : "unica_produto";
  return tipo;
}

/** Tipo de nota sugerido para o próximo anexo, pelo que já foi lançado nesta OC ou pelo hábito do fornecedor. */
export function tipoSugerido(perfil: Pick<PerfilFornecedor, "nf_padrao"> | null | undefined, f: NotaFiscalSalva | null | undefined, oc: OcRef): TipoNf {
  if (temNf(f) && f!.nf_tipo && Math.abs((f!.nf_valor ?? 0) - oc.valor_total) > 0.011) return f!.nf_tipo === "produto" ? "servico" : "produto";
  const p = perfil?.nf_padrao;
  if (p === "servico" || p === "unica_servico") return "servico";
  if (p === "produto" || p === "unica_produto" || p === "separada") return "produto";
  return oc.valor_pecas > 0 ? "produto" : "servico";
}

const PALAVRAS_VAZIAS = new Set(["ltda", "me", "epp", "eireli", "sa", "s/a", "de", "da", "do", "das", "dos", "e", "comercio", "servicos", "servico", "industria", "cia"]);
const tokens = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((t) => t.length >= 3 && !PALAVRAS_VAZIAS.has(t));
/** Mesmo fornecedor? (alguma palavra significativa em comum no nome) — só então o CNPJ lido é aprendido. */
export function mesmoFornecedor(a: string | null | undefined, b: string | null | undefined) {
  const ta = new Set(tokens(a));
  return tokens(b).some((t) => ta.has(t));
}

/** CNPJ que vale para conferir: o da OC; sem ele, o aprendido do fornecedor. */
export const cnpjReferencia = (ocCnpj: string | null | undefined, perfil: Pick<PerfilFornecedor, "cnpj"> | null | undefined) => (ocCnpj ?? "").trim() || perfil?.cnpj || null;

/** Dica para a leitura da IA com o que já se sabe do fornecedor. */
export function dicaLeitura(fornecedor: string, perfil: PerfilFornecedor | null | undefined, oc: OcRef): string {
  const brl2 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const partes = [`Fornecedor da ordem de compra: ${fornecedor}. Valor da OC: ${brl2(oc.valor_total)} (peças ${brl2(oc.valor_pecas)}, serviços ${brl2(oc.valor_servicos)}).`];
  if (perfil?.cnpj) partes.push(`CNPJ já conhecido deste fornecedor: ${perfil.cnpj}.`);
  if (perfil?.nf_padrao) partes.push(`Hábito aprendido: ${PADRAO_LABEL[perfil.nf_padrao]}.`);
  return partes.join(" ");
}
export const PADRAO_LABEL: Record<PadraoNf, string> = {
  produto: "emite só NF de produto", servico: "emite só nota de serviço", unica_produto: "emite uma NF de produto com o valor total",
  unica_servico: "emite uma nota de serviço única com o valor total", separada: "emite NF de produto e nota de serviço separadas",
};
