import { nomeRh } from "@/lib/nome-rh";
// Relatório de divergências da fatura do posto em PDF e Excel, no layout do extrato do fornecedor
// (Movimentação | Dados adicionais | Placa | KM | COO/NFe | Descrição | Qtde. | R$ (UN.) | Total) + colunas da conferência.
// Norauto à esquerda, posto à direita. Gerado no navegador.
import type { Analise } from "./aprovacao-posto";
import { ORIGEM_LABEL } from "./aprovacao-posto";
import { linhasRelatorio, resumoProdutosFornecedor, totaisRelatorio } from "./divergencias-posto";

export type DadosRelatorioDivergencias = {
  posto: string | null; cnpj: string | null; nf: string | null; arquivo: string | null;
  periodo_inicio: string | null; periodo_fim: string | null;
  parceiro: { nome: string | null; cnpj: string | null } | null;
  analise: Analise;
  aprovacao?: { decisao: string; valor_aprovado: number; nome: string; cargo: string; assinado_em: string; codigo: string; assinatura?: string | null } | null;
};

const NAVY: [number, number, number] = [37, 38, 122];
const ROSA: [number, number, number] = [253, 226, 226];
const AMARELO: [number, number, number] = [255, 246, 214];
const M = 28;
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const n2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n3 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const sinal = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${n2(n)}`);

export function nomeArquivoDivergencias(d: Pick<DadosRelatorioDivergencias, "posto" | "periodo_inicio" | "periodo_fim">) {
  const p = (d.posto ?? "posto").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40);
  return `divergencias-${p}-${fd(d.periodo_inicio).replaceAll("/", "-")}-a-${fd(d.periodo_fim).replaceAll("/", "-")}`;
}

export async function gerarPdfDivergencias(d: DadosRelatorioDivergencias, opts: { soDivergencias?: boolean } = {}): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos({ cnpj: d.cnpj, nome: d.posto });
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 64;
  let y = TOP;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const garantir = (h: number) => { if (y + h > H - 40) { doc.addPage(); y = TOP; } };
  const todas = linhasRelatorio(d.analise);
  const linhas = opts.soDivergencias ? todas.filter((l) => l.marca !== "ok") : todas;
  const tot = totaisRelatorio(d.analise);
  const agora = new Date();

  // Cabeçalho no formato do extrato do posto.
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text(d.posto ?? "Posto", M, y);
  doc.setFont("helvetica", "normal"); doc.text(d.cnpj ?? "", W / 2, y, { align: "center" });
  doc.text(`Impresso em: ${agora.toLocaleDateString("pt-BR")} às ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`, W - M, y, { align: "right" });
  y += 20;
  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text(opts.soDivergencias ? "EXTRATO DE CONFERÊNCIA — SOMENTE DIVERGÊNCIAS" : "EXTRATO DE CONFERÊNCIA COM DIVERGÊNCIAS (POR PARCEIRO)", W / 2, y, { align: "center" });
  y += 16;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
  doc.text(`Período: ${fd(d.periodo_inicio)} à ${fd(d.periodo_fim)} (período completo da nota)  ·  NF: ${d.nf ?? "—"}  ·  Base: extrato do posto${d.arquivo ? ` (${d.arquivo})` : ""} × planilha SharePoint × lançamentos dos motoristas`, M, y);
  y += 6;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: 50 }, theme: "grid", styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [235, 235, 240], textColor: 20, fontSize: 7 },
    head: [["Parceiro de negócio", "CPF/CNPJ", "Linhas no extrato", "Com divergência", "Com observação", "Lançado e não faturado"]],
    body: [[d.parceiro?.nome ?? "Norauto", d.parceiro?.cnpj ?? "—", String(tot.qtdLinhas), String(tot.qtdDivergencias), String(tot.qtdObservacoes), String(tot.qtdNaoFaturado)]],
  });
  y = lastY() + 8;

  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: 50 }, theme: "grid",
    styles: { fontSize: 6.4, cellPadding: 1.8, overflow: "linebreak" }, headStyles: { fillColor: NAVY, fontSize: 6.6, halign: "center" },
    columnStyles: {
      0: { cellWidth: 54 }, 1: { cellWidth: 58 }, 2: { cellWidth: 40 }, 3: { cellWidth: 44, halign: "right" }, 4: { cellWidth: 34 },
      5: { cellWidth: 92 }, 6: { cellWidth: 36, halign: "right" }, 7: { cellWidth: 30, halign: "right" }, 8: { cellWidth: 44, halign: "right" },
      9: { cellWidth: 38, halign: "right" }, 10: { cellWidth: 42, halign: "right" }, 11: { cellWidth: 38, halign: "right" },
      12: { cellWidth: "auto" }, 13: { cellWidth: 42, halign: "right" },
    },
    head: [["Movimentação", "Dados adicionais", "Placa", "KM", "COO/NFe", "Descrição", "Qtde.", "R$ (UN.)", "Total", "Sistema (L)", "Sistema (R$)", "Dif. (R$)", "Situação / divergência", "A contestar"]],
    body: linhas.map((l) => [
      fd(l.data), nomeRh(l.motorista, ""), l.placa, l.km == null ? "" : n2(l.km), l.cupom ?? "", l.produto ?? "", n3(l.qtde), l.preco == null ? "" : n3(l.preco), n2(l.total),
      l.sistemaLitros == null ? "—" : n2(l.sistemaLitros), l.sistemaValor == null ? "—" : n2(l.sistemaValor), sinal(l.difValor),
      l.marca === "ok" ? "Confere" : `${l.situacao}${l.motivos ? ": " + l.motivos : ""}`, l.contestar ? n2(l.contestar) : "",
    ]),
    didParseCell: (h) => {
      if (h.section !== "body") return;
      const l = linhas[h.row.index];
      if (l?.marca === "divergencia") h.cell.styles.fillColor = ROSA;
      else if (l?.marca === "observacao") h.cell.styles.fillColor = AMARELO;
      if (l?.marca === "divergencia" && (h.column.index === 12 || h.column.index === 13)) { h.cell.styles.textColor = [170, 0, 0]; h.cell.styles.fontStyle = "bold"; }
    },
  });
  y = lastY() + 6;
  garantir(14);
  doc.setFontSize(7); doc.setTextColor(90);
  doc.text("Rosa = divergência a analisar (valor, litros, placa, sem lançamento interno, repetida). Amarelo = confere com observação (data vizinha, placa corrigida, km).", M, y + 6);
  doc.setTextColor(20); y += 14;

  // Resumo por produto + totais (como o rodapé do extrato do posto).
  const prod = resumoProdutosFornecedor(todas);
  garantir(70 + Math.max(prod.length, 8) * 18);
  const meio = (W - 2 * M) / 2;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M + meio + 8, top: 50 }, theme: "grid", styles: { fontSize: 7.5 }, headStyles: { fillColor: NAVY },
    head: [["Descrição", "R$ (UN.)", "Qtde.", "Total (R$)"]],
    body: prod.map((p) => [p.descricao, p.preco == null ? "—" : n3(p.preco), n3(p.qtde), n2(p.total)]),
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
  });
  const yProd = lastY();
  autoTable(doc, {
    startY: y, margin: { left: M + meio + 8, right: M, top: 50 }, theme: "grid", styles: { fontSize: 7.5 }, headStyles: { fillColor: NAVY },
    head: [["Totais da conferência", "R$"]],
    body: [
      ["Total deste extrato (+)", n2(tot.totalExtrato)],
      ["Conferido com o sistema", n2(tot.conferido)],
      ["Divergente (valor/litros/fontes)", n2(tot.divergente)],
      ["Sem lançamento interno", n2(tot.soFatura)],
      ["Fora da frota / repetido / incompleto", n2(tot.foraFrotaRepetido)],
      ["Total a contestar (-)", n2(tot.contestar)],
      ["Sugerido para pagar", n2(tot.sugerido)],
      [`Sistema no período (${tot.sistema.qtd} lançamentos)`, n2(tot.sistema.valor)],
    ],
    columnStyles: { 1: { halign: "right" } },
    didParseCell: (h) => { if (h.section === "body" && (h.row.index === 5 || h.row.index === 6)) h.cell.styles.fontStyle = "bold"; },
  });
  y = Math.max(yProd, lastY()) + 12;
  for (const g of d.analise.inconsistenciasGerais) { garantir(12); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(`• ${g.motivo}`, M, y); y += 11; }

  if (d.analise.soInterno.length) {
    garantir(30 + Math.min(d.analise.soInterno.length, 6) * 12);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text(`Lançado internamente e não faturado pelo posto (${d.analise.soInterno.length}) — conferir com o posto`, M, y + 4); y += 8;
    doc.setFont("helvetica", "normal");
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 50 }, theme: "grid", styles: { fontSize: 7 }, headStyles: { fillColor: NAVY },
      head: [["Data", "Placa", "Origem", "Litros", "Valor", "Motorista", "Posto informado"]],
      body: d.analise.soInterno.map((x) => [fd(x.data), x.placa ?? "—", ORIGEM_LABEL[x.origem] ?? x.origem, n2(x.litros), n2(x.valor_total), nomeRh(x.motorista), x.posto ?? "—"]),
    });
    y = lastY() + 10;
  }

  // Assinaturas.
  garantir(110);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("ASSINATURAS", M, y + 4); y += 12;
  const larg = (W - 2 * M - 40) / 3;
  const caixas: { t: string; nome?: string; sub?: string; img?: string | null }[] = [
    { t: "Conferido por (analista de frota)" },
    d.aprovacao
      ? { t: "Aprovado por (gerente geral / administrador)", nome: `${d.aprovacao.nome} — ${d.aprovacao.cargo}`, sub: `${d.aprovacao.decisao} · ${brl(d.aprovacao.valor_aprovado)} · ${new Date(d.aprovacao.assinado_em).toLocaleString("pt-BR")} · Código ${d.aprovacao.codigo}`, img: d.aprovacao.assinatura }
      : { t: "Aprovado por (gerente geral / administrador)" },
    { t: `De acordo — ${d.posto ?? "posto"}` },
  ];
  caixas.forEach((c, i) => {
    const x = M + i * (larg + 20);
    doc.setDrawColor(180); doc.rect(x, y, larg, 86);
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.text(c.t, x + 6, y + 11);
    if (c.img) { try { doc.addImage(c.img, "PNG", x + 6, y + 15, 120, 40); } catch { /* imagem inválida */ } }
    doc.setDrawColor(120); doc.line(x + 6, y + 60, x + larg - 6, y + 60);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7);
    doc.text(c.nome ?? "Nome:", x + 6, y + 70);
    doc.text(c.sub ? doc.splitTextToSize(c.sub, larg - 12) : "Data: ____/____/______", x + 6, y + 79);
  });
  y += 96;

  const total = doc.getNumberOfPages();
  for (let pg = 1; pg <= total; pg++) {
    doc.setPage(pg);
    logos.desenharFaixaLogos(doc as never, faixa, { top: 10, margin: M, altura: 26 });
    doc.setDrawColor(220); doc.line(M, H - 24, W - M, H - 24);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Conferência da fatura · ${d.posto ?? ""} · ${fd(d.periodo_inicio)} a ${fd(d.periodo_fim)}${d.nf ? ` · NF ${d.nf}` : ""}`, M, H - 12);
    doc.text(`Página: ${pg}/${total}`, W - M, H - 12, { align: "right" });
    doc.setTextColor(20);
  }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Divergências do posto" });
  return doc.output("blob");
}

export async function gerarExcelDivergencias(d: DadosRelatorioDivergencias): Promise<Blob> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const fonte = { name: "Arial", size: 9 };
  const linhas = linhasRelatorio(d.analise);
  const tot = totaisRelatorio(d.analise);

  const ws = wb.addWorksheet("Extrato conferido", { views: [{ state: "frozen", ySplit: 4 }] });
  ws.getCell("A1").value = `${d.posto ?? "Posto"} · CNPJ ${d.cnpj ?? "—"}`;
  ws.getCell("A1").font = { ...fonte, bold: true, size: 11 };
  ws.getCell("A2").value = `Extrato de conferência com divergências · Período ${fd(d.periodo_inicio)} à ${fd(d.periodo_fim)} · NF ${d.nf ?? "—"} · Parceiro ${d.parceiro?.nome ?? "Norauto"} ${d.parceiro?.cnpj ?? ""}`;
  ws.getCell("A2").font = fonte;
  const cab = ["Linha", "Movimentação", "Dados adicionais", "Placa", "KM", "COO/NFe", "Descrição", "Qtde.", "R$ (UN.)", "Total", "Fonte interna", "Sistema (L)", "Sistema (R$)", "Dif. litros", "Dif. R$", "Situação", "Motivo", "A contestar"];
  const larguras = [6, 12, 20, 10, 10, 10, 28, 10, 10, 12, 12, 11, 12, 10, 10, 26, 70, 12];
  const hr = ws.getRow(4);
  cab.forEach((c, i) => { const cell = hr.getCell(i + 1); cell.value = c; cell.font = { ...fonte, bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
  larguras.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  linhas.forEach((l, i) => {
    const r = ws.getRow(5 + i);
    r.values = [l.linha, l.data ? new Date(l.data + "T12:00:00Z") : null, nomeRh(l.motorista, ""), l.placa, l.km, l.cupom ?? "", l.produto ?? "", l.qtde, l.preco, l.total,
      l.fonte ?? "—", l.sistemaLitros, l.sistemaValor, l.difLitros, l.difValor, l.situacao, l.motivos, l.contestar || null];
    r.font = fonte;
    r.getCell(2).numFmt = "dd/mm/yyyy";
    [8, 12, 14].forEach((c) => (r.getCell(c).numFmt = "#,##0.000"));
    [9].forEach((c) => (r.getCell(c).numFmt = "#,##0.000"));
    [10, 13, 15, 18].forEach((c) => (r.getCell(c).numFmt = "#,##0.00;(#,##0.00);-"));
    r.getCell(5).numFmt = "#,##0";
    const cor = l.marca === "divergencia" ? "FFFDE2E2" : l.marca === "observacao" ? "FFFFF6D6" : null;
    if (cor) for (let c = 1; c <= cab.length; c++) r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: cor } };
  });
  const fim = 4 + linhas.length;
  const tr = ws.getRow(fim + 1);
  tr.getCell(7).value = "TOTAL";
  tr.getCell(8).value = { formula: `SUM(H5:H${fim})` };
  tr.getCell(10).value = { formula: `SUM(J5:J${fim})` };
  tr.getCell(13).value = { formula: `SUM(M5:M${fim})` };
  tr.getCell(18).value = { formula: `SUM(R5:R${fim})` };
  tr.font = { ...fonte, bold: true };
  [8].forEach((c) => (tr.getCell(c).numFmt = "#,##0.000"));
  [10, 13, 18].forEach((c) => (tr.getCell(c).numFmt = "#,##0.00"));
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: fim, column: cab.length } };

  const rs = wb.addWorksheet("Resumo");
  rs.columns = [{ width: 44 }, { width: 14 }, { width: 14 }, { width: 16 }];
  rs.addRow(["Resumo por produto (como no extrato do posto)"]).font = { ...fonte, bold: true };
  rs.addRow(["Descrição", "R$ (UN.)", "Qtde.", "Total (R$)"]).font = { ...fonte, bold: true };
  for (const p of resumoProdutosFornecedor(linhas)) { const r = rs.addRow([p.descricao, p.preco, p.qtde, p.total]); r.font = fonte; r.getCell(2).numFmt = "#,##0.000"; r.getCell(3).numFmt = "#,##0.000"; r.getCell(4).numFmt = "#,##0.00"; }
  rs.addRow([]);
  rs.addRow(["Totais da conferência", "", "", "R$"]).font = { ...fonte, bold: true };
  const t: [string, number][] = [
    ["Total deste extrato", tot.totalExtrato], ["Conferido com o sistema", tot.conferido], ["Divergente", tot.divergente],
    ["Sem lançamento interno", tot.soFatura], ["Fora da frota / repetido / incompleto", tot.foraFrotaRepetido],
    ["Total a contestar", tot.contestar], ["Sugerido para pagar", tot.sugerido], [`Sistema no período (${tot.sistema.qtd} lançamentos)`, tot.sistema.valor],
  ];
  for (const [k, v] of t) { const r = rs.addRow([k, "", "", v]); r.font = fonte; r.getCell(4).numFmt = "#,##0.00"; }
  rs.addRow(["Fonte: extrato do posto importado no sistema; conferência com planilha SharePoint e lançamentos dos motoristas."]).font = { ...fonte, italic: true };

  if (d.analise.soInterno.length) {
    const ni = wb.addWorksheet("Não faturado");
    ni.columns = [{ header: "Data", width: 12 }, { header: "Placa", width: 10 }, { header: "Origem", width: 20 }, { header: "Litros", width: 10 }, { header: "Valor", width: 12 }, { header: "Motorista", width: 26 }, { header: "Posto informado", width: 26 }];
    ni.getRow(1).font = { ...fonte, bold: true };
    for (const x of d.analise.soInterno) { const r = ni.addRow([new Date(x.data + "T12:00:00Z"), x.placa, ORIGEM_LABEL[x.origem] ?? x.origem, x.litros, x.valor_total, nomeRh(x.motorista, ""), x.posto]); r.font = fonte; r.getCell(1).numFmt = "dd/mm/yyyy"; r.getCell(5).numFmt = "#,##0.00"; }
  }
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Divergências do posto" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
