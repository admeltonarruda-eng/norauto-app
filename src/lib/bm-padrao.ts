/** Padrão único de BM gerado pelo sistema (versionado). Conteúdo puro + PDF; BMs anexados nunca passam por aqui. */
export type BmLayout = { titulo?: string; observacao?: string; mostrarGlosa?: boolean; /** "bmm" = modelo do BMM Norauto em uso (paisagem, demonstrativo financeiro). */ modelo?: "bmm" };
export type BmItemConteudo = { descricao: string; unidade: string; quantidade: number; valorUnitario: number; total: number; glosa: number; item?: string; aplicacao?: string };
export type BmConteudo = {
  padrao: { id: string; versao: string };
  emitente: { razaoSocial: string; cnpj: string | null };
  tomador: { razaoSocial: string; cnpj: string | null };
  contrato: { numero: string | null; codSap: string | null };
  bmNumero: string; competencia: string | null; periodoInicio: string; periodoFim: string;
  itens: BmItemConteudo[];
  valores: { contrato: number | null; anteriores: number; bruto: number; glosa: number; glosaSla: number; atual: number; realizado: number; saldo: number | null };
  layout: BmLayout; geradoEm: string;
  /** Só no modelo "bmm". */
  extra?: { objeto: string | null; inicio: string | null; termino: string | null;
    historico?: { bm: string; competencia: string | null; inicio: string | null; fim: string | null; valor: number; acumulado: number; saldo: number | null; atual?: boolean }[] };
};

export type DadosBm = {
  padrao: { id: string; versao: string; layout: BmLayout };
  filial: { razao_social: string | null; nome: string | null; cnpj: string | null } | null;
  empresaNorauto: string | null;
  contrato: { numero_contrato: string | null; cod_sap: string | null; contratada: string | null; cnpj: string | null; valor_contratual: number | null; objeto?: string | null; data_inicio?: string | null; termino?: string | null };
  medicao: { competencia: string | null; periodo_inicio: string; periodo_fim: string; valor_bruto: number; valor_glosa: number; valor_glosa_sla: number; valor_liquido: number };
  itens: { descricao: string; unidade: string; quantidade: number; valor: number; valor_glosa: number; linha?: string | null; tipo?: string | null }[];
  anteriores: { valor_liquido: number; competencia?: string | null; periodo_inicio?: string | null; periodo_fim?: string | null }[];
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
  const { data: ct, error: e2 } = await db.from("contracts").select("numero_contrato,cod_sap,contratada,cnpj,objeto,valor_contratual,empresa_norauto,filial_id,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado,vigencia_meses").eq("id", med.contract_id).single();
  if (e2 || !ct) throw new Error("Contrato não encontrado ou sem acesso.");
  const [fil, itens, ant, qqp, seq] = await Promise.all([
    ct.filial_id ? db.from("filiais").select("razao_social,nome,cnpj").eq("id", ct.filial_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("measurement_items").select("quantidade,valor,valor_glosa,qqp_items(descricao,unidade,linha,tipo)").eq("measurement_id", measurementId),
    db.from("measurements").select("valor_liquido,competencia,periodo_inicio,periodo_fim").eq("contract_id", med.contract_id).lt("periodo_fim", med.periodo_fim).order("periodo_fim").neq("status", "rascunho").neq("status", "rejeitado"),
    db.from("qqp_items").select("preco_unitario,quantidade_contratada").eq("contract_id", med.contract_id),
    db.from("measurements").select("id", { count: "exact", head: true }).eq("contract_id", med.contract_id).lt("periodo_fim", med.periodo_fim).neq("status", "rejeitado"),
  ]);
  // Valor do contrato = QQP quando existe; senão referência mensal × meses de vigência (mesma regra do painel de receita).
  const qqpTotal = ((qqp.data ?? []) as { preco_unitario: number; quantidade_contratada: number | null }[]).reduce((s2, q) => s2 + (Number(q.preco_unitario) || 0) * (Number(q.quantidade_contratada) || 0), 0);
  const vc = ct.data_inicio && ct.data_vencimento ? valorContratado({ id: med.contract_id, data_inicio: ct.data_inicio, data_vencimento: ct.data_vencimento, termino_aditivo_vigente: ct.termino_aditivo_vigente, prazo_indeterminado: !!ct.prazo_indeterminado, vigencia_meses: ct.vigencia_meses }, qqpTotal, Number(ct.valor_contratual) || 0) : null;
  return {
    padrao: { id: padrao.id, versao: padrao.versao, layout: (padrao.layout ?? {}) as BmLayout },
    filial: fil.data ?? null, empresaNorauto: ct.empresa_norauto ?? null,
    contrato: { numero_contrato: ct.numero_contrato, cod_sap: ct.cod_sap, contratada: ct.contratada, cnpj: ct.cnpj, valor_contratual: vc && vc.valor > 0 ? vc.valor : null, objeto: ct.objeto ?? null, data_inicio: ct.data_inicio ?? null, termino: ct.termino_aditivo_vigente || (ct.prazo_indeterminado ? null : ct.data_vencimento) || null },
    medicao: med,
    itens: ((itens.data ?? []) as { quantidade: number; valor: number; valor_glosa: number; qqp_items: { descricao: string; unidade: string; linha: string | null; tipo: string | null } | null }[])
      .map((i) => ({ descricao: i.qqp_items?.descricao ?? "Item", unidade: i.qqp_items?.unidade ?? "—", quantidade: i.quantidade, valor: i.valor, valor_glosa: i.valor_glosa, linha: i.qqp_items?.linha ?? null, tipo: i.qqp_items?.tipo ?? null })),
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
    itens: (() => {
      const base = d.itens.map((i) => ({ descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade) || 0,
        valorUnitario: Number(i.quantidade) ? r2(Number(i.valor) / Number(i.quantidade)) : 0, total: r2(Number(i.valor) || 0), glosa: r2(Number(i.valor_glosa) || 0) }));
      if (d.padrao.layout?.modelo !== "bmm") return base;
      const cod = codigosItensQqp(d.itens.map((i) => i.linha ?? null));
      return base.map((b, k) => ({ ...b, item: cod[k]!, aplicacao: (d.itens[k]?.tipo ?? "").toUpperCase() || "—" }))
        .sort((a, b) => compararCodigoItem(a.item, b.item));
    })(),
    valores: { contrato: vc, anteriores, bruto: r2(Number(d.medicao.valor_bruto) || 0), glosa: r2(Number(d.medicao.valor_glosa) || 0),
      glosaSla: r2(Number(d.medicao.valor_glosa_sla) || 0), atual, realizado, saldo: vc != null ? r2(vc - realizado) : null },
    layout: d.padrao.layout ?? {}, geradoEm: d.geradoEm,
    ...(d.padrao.layout?.modelo === "bmm" ? { extra: { objeto: d.contrato.objeto ?? null, inicio: d.contrato.data_inicio ?? null, termino: d.contrato.termino ?? null, historico: historicoBm(d, vc, atual) } } : {}),
  };
}

/** Histórico de medições do contrato até este BM: valor, acumulado e saldo restante após cada uma. */
export function historicoBm(d: DadosBm, vc: number | null, atual: number) {
  let acc = 0;
  const linhas = [...d.anteriores.map((m) => ({ competencia: m.competencia ?? null, inicio: m.periodo_inicio ?? null, fim: m.periodo_fim ?? null, valor: r2(Number(m.valor_liquido) || 0) })),
    { competencia: d.medicao.competencia, inicio: d.medicao.periodo_inicio, fim: d.medicao.periodo_fim, valor: atual, atual: true as const }];
  const n0 = (d.bmsAnteriores ?? d.anteriores.length) + 1 - linhas.length;
  return linhas.map((l, k) => { acc = r2(acc + l.valor); return { bm: String(n0 + k + 1).padStart(2, "0"), ...l, acumulado: acc, saldo: vc != null ? r2(vc - acc) : null }; });
}

/** Linha do QQP no padrão por cliente: contrato 10, 20, 30…; 1º aditivo 10.10, 10.20…; 2º aditivo 20.10, 20.20…; e assim por diante. */
export const CODIGO_ITEM_QQP = /^[1-9]\d*0(\.[1-9]\d*0)?$/;
export const codigoItemValido = (linha: string | null | undefined) => !!linha && CODIGO_ITEM_QQP.test(linha.trim());
/** Usa a linha do QQP quando já está no padrão; senão numera na ordem (10, 20, 30…) sem repetir códigos usados. Não altera o QQP. */
export function codigosItensQqp(linhas: (string | null)[]): string[] {
  const usados = new Set(linhas.filter(codigoItemValido).map((l) => l!.trim()));
  let n = 0;
  return linhas.map((l) => {
    if (codigoItemValido(l)) return l!.trim();
    do n += 10; while (usados.has(String(n)));
    usados.add(String(n)); return String(n);
  });
}
export function compararCodigoItem(a: string, b: string) {
  const [a1 = 0, a2 = 0] = a.split(".").map(Number), [b1 = 0, b2 = 0] = b.split(".").map(Number);
  // contrato original (sem ponto) primeiro; aditivos agrupados pelo nº do aditivo
  const ga = a.includes(".") ? a1 : 0, gb = b.includes(".") ? b1 : 0;
  return ga - gb || (a.includes(".") ? a2 - b2 : a1 - b1);
}

const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CT = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function ate999(n: number): string {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100, p: string[] = [];
  if (c) p.push(CT[c]!);
  if (r) p.push(r < 20 ? UN[r]! : DZ[Math.floor(r / 10)]! + (r % 10 ? " e " + UN[r % 10] : ""));
  return p.join(" e ");
}
function inteiro(n: number): string {
  if (n === 0) return "zero";
  const g = [["", ""], ["mil", "mil"], ["milhão", "milhões"], ["bilhão", "bilhões"]];
  const partes: { t: string; v: number }[] = [];
  for (let i = 0; n > 0 && i < g.length; i++, n = Math.floor(n / 1000)) {
    const v = n % 1000; if (!v) continue;
    const t = i === 1 && v === 1 ? "mil" : `${ate999(v)}${i ? " " + g[i]![v > 1 ? 1 : 0] : ""}`;
    partes.unshift({ t, v });
  }
  return partes.map((p, k) => (k === 0 ? p.t : (k === partes.length - 1 && (p.v < 100 || p.v % 100 === 0) ? " e " : ", ") + p.t)).join("");
}
/** Valor por extenso em reais (ex.: 3300 → "três mil e trezentos reais"). */
export function valorPorExtenso(v: number): string {
  const c = Math.round(Math.abs(v) * 100), r = Math.floor(c / 100), cs = c % 100;
  const reais = r ? `${inteiro(r)}${/(milhão|milhões|bilhão|bilhões)$/.test(inteiro(r)) ? " de" : ""} ${r === 1 ? "real" : "reais"}` : "";
  const cent = cs ? `${inteiro(cs)} ${cs === 1 ? "centavo" : "centavos"}` : "";
  return [reais, cent].filter(Boolean).join(" e ") || "zero reais";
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
  if (c.layout.modelo === "bmm") return montarBmmPdf(c, hash, opts, jsPDF, autoTable);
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

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
/** Modelo BMM Norauto (o mesmo dos BMMs anexados), com melhorias: cliente identificado, glosas, código padrão das linhas e rodapé de conferência. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function montarBmmPdf(c: BmConteudo, hash: string, opts: { previa?: boolean; logos?: (doc: unknown, margem: number) => number }, jsPDF: any, autoTable: any) {
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const M = 30, PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  const fim = () => (doc as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  if (opts.previa) { doc.setFontSize(110); doc.setTextColor(235); doc.text("PRÉVIA", PW / 2, PH * 0.7, { align: "center", angle: 20 }); doc.setTextColor(0); }
  let y = (opts.logos ? opts.logos(doc, M) : 30) + 14;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text(c.layout.titulo || "BOLETIM DE MEDIÇÃO - BM", PW / 2, y, { align: "center" }); y += 8;
  const comp = (c.competencia ?? "").toUpperCase();
  const mesIdx = Number(comp.slice(0, 2)) || MESES.findIndex((m) => comp.startsWith(m.slice(0, 3))) + 1 || Number(c.periodoFim.slice(5, 7));
  const mesNome = MESES[mesIdx - 1] ?? (c.competencia ?? "—");
  const ano = c.periodoFim.slice(0, 4);
  const L = { fontStyle: "bold", fillColor: [235, 235, 240] };
  const glosa = c.layout.mostrarGlosa !== false && (c.valores.glosa > 0 || c.valores.glosaSla > 0);
  autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 8, cellPadding: 3, valign: "middle" },
    head: [[{ content: "BOLETIM DE MEDIÇÃO", colSpan: 2 }, { content: "DEMONSTRATIVO FINANCEIRO", colSpan: 2 }, { content: "", colSpan: 2 }]],
    headStyles: { fillColor: [40, 40, 90], halign: "center" },
    columnStyles: { 0: { cellWidth: 110 }, 1: { cellWidth: 200 }, 2: { cellWidth: 120 }, 3: { cellWidth: 110, halign: "right" }, 4: { cellWidth: 120 } },
    body: [
      [{ content: "CONTRATO Nº", styles: L }, c.contrato.numero ?? "—", { content: "VALOR DO CONTRATO", styles: L }, brl(c.valores.contrato), { content: "BM Nº", styles: L }, `${c.bmNumero}/${ano}`],
      [{ content: "CNPJ (CONTRATADA)", styles: L }, c.emitente.cnpj ?? "—", { content: "BM'S ANTERIORES", styles: L }, brl(c.valores.anteriores), { content: "MÊS DE EXECUÇÃO", styles: L }, mesNome],
      [{ content: "RAZÃO SOCIAL", styles: L }, c.emitente.razaoSocial, { content: glosa ? "VALOR BRUTO" : "MEDIÇÃO ATUAL", styles: L }, brl(glosa ? c.valores.bruto : c.valores.atual), { content: "INÍCIO DO CONTRATO", styles: L }, c.extra?.inicio ? dt(c.extra.inicio) : "—"],
      ...(glosa ? [[{ content: "", colSpan: 2 }, { content: "GLOSAS (INCL. SLA)", styles: L }, brl(r2(c.valores.glosa + c.valores.glosaSla)), { content: "", colSpan: 2 }],
        [{ content: "", colSpan: 2 }, { content: "MEDIÇÃO ATUAL", styles: L }, brl(c.valores.atual), { content: "", colSpan: 2 }]] : []),
      [{ content: "CLIENTE (TOMADOR)", styles: L }, `${c.tomador.razaoSocial}\nCNPJ: ${c.tomador.cnpj ?? "—"}`, { content: "SALDO ACUMULADO (REALIZADO)", styles: L }, brl(c.valores.realizado), { content: "TÉRMINO DO CONTRATO", styles: L }, c.extra?.termino ? dt(c.extra.termino) : "INDETERMINADO"],
      [{ content: "DESCRIÇÃO DO SERVIÇO", styles: L }, (c.extra?.objeto ?? "—").toUpperCase(), { content: "SALDO RESTANTE DO CONTRATO", styles: L }, c.valores.saldo != null && c.valores.contrato ? `${brl(c.valores.saldo)} (${((c.valores.saldo / c.valores.contrato) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)` : brl(c.valores.saldo), { content: "CÓDIGO SAP", styles: L }, c.contrato.codSap ?? "—"],
    ] });
  y = fim() + 8;
  const qtdTotal = c.itens.reduce((s, i) => s + i.quantidade, 0);
  autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [40, 40, 90], halign: "center" },
    columnStyles: { 0: { cellWidth: 55, halign: "center" }, 2: { cellWidth: 70, halign: "center" }, 3: { cellWidth: 40, halign: "center" }, 4: { cellWidth: 65, halign: "center" }, 5: { cellWidth: 85, halign: "right" }, 6: { cellWidth: 85, halign: "right" } },
    head: [["ITEM QQP", "DESCRIÇÃO DETALHADA DO SERVIÇO EXECUTADO", "APLICAÇÃO", "UND", "QUANTIDADE", "VALOR UNITÁRIO", "TOTAL A PAGAR"]],
    body: [[{ content: `PERÍODO: ${dt(c.periodoInicio)} A ${dt(c.periodoFim)}`, colSpan: 7, styles: { fontStyle: "bold", halign: "center" } }],
      ...(c.itens.length ? c.itens.map((i) => [i.item ?? "—", i.descricao.toUpperCase(), i.aplicacao ?? "—", i.unidade, i.quantidade.toLocaleString("pt-BR"), brl(i.valorUnitario), brl(i.total)])
        : [["10", "VALOR GLOBAL DA MEDIÇÃO", "—", "VB", "1", brl(c.valores.bruto), brl(c.valores.bruto)]]),
      ...(glosa ? [[{ content: "GLOSAS (INCL. SLA)", colSpan: 6, styles: { halign: "right" } }, `- ${brl(r2(c.valores.glosa + c.valores.glosaSla))}`]] : [])],
    foot: [[{ content: "TOTAL DO BM:", colSpan: 4 }, { content: qtdTotal.toLocaleString("pt-BR"), styles: { halign: "center" } }, "", { content: brl(c.valores.atual), styles: { halign: "right" } }]],
    footStyles: { fillColor: [235, 235, 240], textColor: 0, fontStyle: "bold" } });
  y = fim() + 14;
  doc.setFont("helvetica", "bold"); doc.setFontSize(9);
  const hist = c.extra?.historico ?? [];
  if (hist.length) {
    autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 7.5, cellPadding: 2.5 }, headStyles: { fillColor: [40, 40, 90], halign: "center" },
      columnStyles: { 0: { halign: "center" }, 1: { halign: "center" }, 2: { halign: "center" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
      head: [[{ content: "HISTÓRICO DE MEDIÇÕES DO CONTRATO", colSpan: 6 }], ["BM Nº", "COMPETÊNCIA", "PERÍODO", "VALOR MEDIDO", "SALDO ACUMULADO", "SALDO RESTANTE"]],
      body: hist.map((h) => { const st = h.atual ? { fontStyle: "bold", fillColor: [235, 235, 240] } : {};
        return [h.bm, h.competencia ?? "—", h.inicio && h.fim ? `${dt(h.inicio)} a ${dt(h.fim)}` : "—", brl(h.valor), brl(h.acumulado), brl(h.saldo)].map((v) => ({ content: v, styles: st })); }) });
    y = fim() + 14;
  }
  doc.text(valorPorExtenso(c.valores.atual).toUpperCase(), PW / 2, y, { align: "center" }); y += 20;
  if (c.layout.observacao) { doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(doc.splitTextToSize(c.layout.observacao, PW - 2 * M) as string[], M, y); y += 16; }
  doc.setFont("helvetica", "bold"); doc.text("ASSINATURAS", PW / 2, y, { align: "center" });
  const ys = Math.min(y + 50, PH - 60), w = (PW - 2 * M) / 2;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  [["CONTRATADA", c.emitente.razaoSocial], ["GESTOR DO CONTRATO", c.tomador.razaoSocial]].forEach(([t, n], k) => {
    const cx = M + w * k + w / 2;
    doc.setDrawColor(0); doc.line(cx - 110, ys, cx + 110, ys);
    doc.text(t!, cx, ys + 10, { align: "center" }); doc.text(n!.toUpperCase(), cx, ys + 20, { align: "center" }); doc.text("DATA: ____/____/______", cx, ys + 32, { align: "center" });
  });
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Padrão BM-NRT v${c.padrao.versao} · gerado em ${new Date(c.geradoEm).toLocaleString("pt-BR")} · conferência SHA-256 ${hash}`, M, PH - 14);
  doc.setTextColor(0);
  return doc;
}
