/** Padrão único de BM gerado pelo sistema (versionado). Conteúdo puro + PDF; BMs anexados nunca passam por aqui. */
export type BmLayout = { titulo?: string; observacao?: string; mostrarGlosa?: boolean };
export type BmItemConteudo = { descricao: string; unidade: string; quantidade: number; valorUnitario: number; total: number; glosa: number };
export type BmConteudo = {
  padrao: { id: string; versao: string };
  emitente: { razaoSocial: string; cnpj: string | null };
  tomador: { razaoSocial: string; cnpj: string | null };
  contrato: { numero: string | null; codSap: string | null };
  bmNumero: string; competencia: string | null; periodoInicio: string; periodoFim: string;
  itens: BmItemConteudo[];
  valores: { contrato: number | null; anteriores: number; bruto: number; glosa: number; glosaSla: number; atual: number; realizado: number; saldo: number | null };
  layout: BmLayout; geradoEm: string;
};

export type DadosBm = {
  padrao: { id: string; versao: string; layout: BmLayout };
  filial: { razao_social: string | null; nome: string | null; cnpj: string | null } | null;
  empresaNorauto: string | null;
  contrato: { numero_contrato: string | null; cod_sap: string | null; contratada: string | null; cnpj: string | null; valor_contratual: number | null };
  medicao: { competencia: string | null; periodo_inicio: string; periodo_fim: string; valor_bruto: number; valor_glosa: number; valor_glosa_sla: number; valor_liquido: number };
  itens: { descricao: string; unidade: string; quantidade: number; valor: number; valor_glosa: number }[];
  anteriores: { valor_liquido: number }[];
  /** Quantos BMs (medições não rejeitadas) vêm antes deste no contrato, inclusive os ainda em rascunho. */
  bmsAnteriores?: number;
  geradoEm: string;
};

import { valorContratado } from "./contract-revenue";

/** Cliente mínimo (navegador ou robô) para ler os dados do BM. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

/** Lê do banco tudo que o padrão de BM precisa (respeita a RLS do cliente usado). */
export async function lerDadosBm(db: Db, measurementId: string, padrao: { id: string; versao: string; layout: unknown }, geradoEm = new Date().toISOString()): Promise<DadosBm> {
  const { data: med, error } = await db.from("measurements").select("contract_id,competencia,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido").eq("id", measurementId).single();
  if (error || !med) throw new Error("Medição não encontrada ou sem acesso.");
  const { data: ct, error: e2 } = await db.from("contracts").select("numero_contrato,cod_sap,contratada,cnpj,valor_contratual,empresa_norauto,filial_id,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado,vigencia_meses").eq("id", med.contract_id).single();
  if (e2 || !ct) throw new Error("Contrato não encontrado ou sem acesso.");
  const [fil, itens, ant, qqp, seq] = await Promise.all([
    ct.filial_id ? db.from("filiais").select("razao_social,nome,cnpj").eq("id", ct.filial_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("measurement_items").select("quantidade,valor,valor_glosa,qqp_items(descricao,unidade)").eq("measurement_id", measurementId),
    db.from("measurements").select("valor_liquido").eq("contract_id", med.contract_id).lt("periodo_fim", med.periodo_fim).neq("status", "rascunho").neq("status", "rejeitado"),
    db.from("qqp_items").select("preco_unitario,quantidade_contratada").eq("contract_id", med.contract_id),
    db.from("measurements").select("id", { count: "exact", head: true }).eq("contract_id", med.contract_id).lt("periodo_fim", med.periodo_fim).neq("status", "rejeitado"),
  ]);
  // Valor do contrato = QQP quando existe; senão referência mensal × meses de vigência (mesma regra do painel de receita).
  const qqpTotal = ((qqp.data ?? []) as { preco_unitario: number; quantidade_contratada: number | null }[]).reduce((s2, q) => s2 + (Number(q.preco_unitario) || 0) * (Number(q.quantidade_contratada) || 0), 0);
  const vc = ct.data_inicio && ct.data_vencimento ? valorContratado({ id: med.contract_id, data_inicio: ct.data_inicio, data_vencimento: ct.data_vencimento, termino_aditivo_vigente: ct.termino_aditivo_vigente, prazo_indeterminado: !!ct.prazo_indeterminado, vigencia_meses: ct.vigencia_meses }, qqpTotal, Number(ct.valor_contratual) || 0) : null;
  return {
    padrao: { id: padrao.id, versao: padrao.versao, layout: (padrao.layout ?? {}) as BmLayout },
    filial: fil.data ?? null, empresaNorauto: ct.empresa_norauto ?? null,
    contrato: { numero_contrato: ct.numero_contrato, cod_sap: ct.cod_sap, contratada: ct.contratada, cnpj: ct.cnpj, valor_contratual: vc && vc.valor > 0 ? vc.valor : null },
    medicao: med,
    itens: ((itens.data ?? []) as { quantidade: number; valor: number; valor_glosa: number; qqp_items: { descricao: string; unidade: string } | null }[])
      .map((i) => ({ descricao: i.qqp_items?.descricao ?? "Item", unidade: i.qqp_items?.unidade ?? "—", quantidade: i.quantidade, valor: i.valor, valor_glosa: i.valor_glosa })),
    anteriores: ant.data ?? [],
    bmsAnteriores: seq.count ?? undefined,
    geradoEm,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Monta o conteúdo do BM: Emitente = filial Norauto do contrato; Tomador = cliente do contrato. */
export function montarConteudoBm(d: DadosBm): BmConteudo {
  const anteriores = r2(d.anteriores.reduce((s, m) => s + (Number(m.valor_liquido) || 0), 0));
  const atual = r2(Number(d.medicao.valor_liquido) || 0);
  const realizado = r2(anteriores + atual);
  const vc = d.contrato.valor_contratual != null ? Number(d.contrato.valor_contratual) : null;
  return {
    padrao: { id: d.padrao.id, versao: d.padrao.versao },
    emitente: { razaoSocial: d.filial?.razao_social || d.empresaNorauto || d.filial?.nome || "Norauto", cnpj: d.filial?.cnpj ?? null },
    tomador: { razaoSocial: d.contrato.contratada ?? "—", cnpj: d.contrato.cnpj },
    contrato: { numero: d.contrato.numero_contrato, codSap: d.contrato.cod_sap },
    bmNumero: String((d.bmsAnteriores ?? d.anteriores.length) + 1).padStart(2, "0"),
    competencia: d.medicao.competencia, periodoInicio: d.medicao.periodo_inicio, periodoFim: d.medicao.periodo_fim,
    itens: d.itens.map((i) => ({ descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade) || 0,
      valorUnitario: Number(i.quantidade) ? r2(Number(i.valor) / Number(i.quantidade)) : 0, total: r2(Number(i.valor) || 0), glosa: r2(Number(i.valor_glosa) || 0) })),
    valores: { contrato: vc, anteriores, bruto: r2(Number(d.medicao.valor_bruto) || 0), glosa: r2(Number(d.medicao.valor_glosa) || 0),
      glosaSla: r2(Number(d.medicao.valor_glosa_sla) || 0), atual, realizado, saldo: vc != null ? r2(vc - realizado) : null },
    layout: d.padrao.layout ?? {}, geradoEm: d.geradoEm,
  };
}

/** JSON canônico (chaves ordenadas) para o código de conferência. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
export async function hashConteudo(c: BmConteudo): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonico(c)));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

const brl = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 }));
const dt = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const nomeArquivoBm = (c: BmConteudo, previa?: boolean) =>
  `BM_${(c.contrato.numero ?? "contrato").replace(/[^\w]+/g, "_")}_${(c.competencia ?? "").replace("/", "-")}_v${c.padrao.versao}${previa ? "_PREVIA" : ""}.pdf`;

/** Baixa o PDF no navegador (com logos). */
export async function baixarBmPadraoPdf(c: BmConteudo, hash: string, opts: { previa?: boolean } = {}) {
  const logos = await import("./client-logo");
  const faixa = await logos.prepararFaixaLogos({ cnpj: c.tomador.cnpj ?? undefined, nome: c.tomador.razaoSocial });
  const doc = await montarBmPdf(c, hash, { ...opts, logos: (d, m) => logos.desenharFaixaLogos(d as never, faixa, { top: 24, margin: m }) });
  doc.save(nomeArquivoBm(c, opts.previa));
}

/** Monta o PDF do padrão (sem salvar). `logos` desenha a faixa e devolve o y final; sem ela, só o texto. */
export async function montarBmPdf(c: BmConteudo, hash: string, opts: { previa?: boolean; logos?: (doc: unknown, margem: number) => number } = {}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const M = 40, PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  if (opts.previa) { doc.setFontSize(90); doc.setTextColor(235); doc.text("PRÉVIA", PW / 2, PH * 0.75, { align: "center", angle: 30 }); doc.setTextColor(0); }
  let y = (opts.logos ? opts.logos(doc, M) : 40) + 20;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text(c.layout.titulo || "BOLETIM DE MEDIÇÃO", PW / 2, y, { align: "center" }); y += 16;
  doc.setFontSize(9); doc.setFont("helvetica", "normal");
  doc.text(`BM nº ${c.bmNumero} · Competência ${c.competencia ?? "—"} · Período ${dt(c.periodoInicio)} a ${dt(c.periodoFim)}`, PW / 2, y, { align: "center" }); y += 14;
  autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 8 }, headStyles: { fillColor: [40, 40, 90] },
    head: [["Emitente (Norauto)", "Cliente (Tomador)"]],
    body: [[`${c.emitente.razaoSocial}\nCNPJ: ${c.emitente.cnpj ?? "—"}`, `${c.tomador.razaoSocial}\nCNPJ: ${c.tomador.cnpj ?? "—"}`],
      [`Contrato: ${c.contrato.numero ?? "—"}`, `Código SAP: ${c.contrato.codSap ?? "—"}`]] });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  const glosa = c.layout.mostrarGlosa !== false;
  autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "striped", styles: { fontSize: 8 }, headStyles: { fillColor: [40, 40, 90] },
    head: [["Descrição", "Un.", "Qtd.", "Unitário", "Total", ...(glosa ? ["Glosa"] : [])]],
    body: c.itens.length ? c.itens.map((i) => [i.descricao, i.unidade, i.quantidade.toLocaleString("pt-BR"), brl(i.valorUnitario), brl(i.total), ...(glosa ? [brl(i.glosa)] : [])])
      : [["Valor global da medição", "—", "—", "—", brl(c.valores.bruto), ...(glosa ? [brl(c.valores.glosa)] : [])]] });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  autoTable(doc, { startY: y, margin: { left: PW / 2, right: M }, theme: "plain", styles: { fontSize: 8 },
    body: [["Valor do contrato", brl(c.valores.contrato)], ["BMs anteriores", brl(c.valores.anteriores)], ["Valor bruto", brl(c.valores.bruto)],
      ...(glosa ? [["Glosa", brl(c.valores.glosa)], ["Glosa SLA", brl(c.valores.glosaSla)]] : []),
      ["Medição atual (líquido)", brl(c.valores.atual)], ["Total realizado", brl(c.valores.realizado)], ["Saldo a realizar", brl(c.valores.saldo)]] });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;
  if (c.layout.observacao) { doc.setFontSize(8); doc.text(doc.splitTextToSize(c.layout.observacao, PW - 2 * M) as string[], M, y); }
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Padrão BM-NRT v${c.padrao.versao} · gerado em ${new Date(c.geradoEm).toLocaleString("pt-BR")} · conferência SHA-256 ${hash}`, M, PH - 24);
  return doc;
}
