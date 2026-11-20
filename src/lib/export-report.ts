// Libs pesadas (ExcelJS ~500kb, jsPDF ~350kb, jspdf-autotable ~80kb) são
// carregadas sob demanda para não pesar no bundle inicial.
type JsPdfCtor = (typeof import("jspdf"))["default"];
type AutoTableFn = (typeof import("jspdf-autotable"))["default"];
type ExcelJsNs = typeof import("exceljs");

let _pdfCache: Promise<{ jsPDF: JsPdfCtor; autoTable: AutoTableFn }> | null = null;
async function loadPdf() {
  if (!_pdfCache) {
    _pdfCache = Promise.all([import("jspdf"), import("jspdf-autotable")]).then(
      ([j, a]) => ({ jsPDF: j.default, autoTable: a.default }),
    );
  }
  return _pdfCache;
}
let _xlsxCache: Promise<ExcelJsNs> | null = null;
async function loadExcel() {
  if (!_xlsxCache) _xlsxCache = import("exceljs");
  return _xlsxCache;
}

export type ExportColumn = { header: string; key: string; align?: "left" | "right" };
export type { ClienteRef } from "@/lib/client-logo";
import type { ClienteRef } from "@/lib/client-logo";

async function faixa(cliente?: ClienteRef | null) {
  const m = await import("@/lib/client-logo");
  return { f: await m.prepararFaixaLogos(cliente), draw: m.desenharFaixaLogos };
}

export async function exportToExcel(filename: string, columns: ExportColumn[], rows: any[]) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Relatório");
  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: Math.max(12, Math.min(40, c.header.length + 4)),
    style: { alignment: { horizontal: c.align ?? "left" } },
  }));
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) => {
    const o: Record<string, any> = {};
    columns.forEach((c) => (o[c.key] = r[c.key] ?? ""));
    ws.addRow(o);
  });
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: filename }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportToPDF(
  filename: string,
  title: string,
  columns: ExportColumn[],
  rows: any[],
  opts: { cliente?: ClienteRef | null } = {},
) {
  const [{ jsPDF, autoTable }, logos] = await Promise.all([loadPdf(), faixa(opts.cliente)]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const y0 = logos.draw(doc as any, logos.f, { top: 16, margin: 40 });
  doc.setFontSize(14);
  doc.text(title, 40, y0 + 10);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(new Date().toLocaleString("pt-BR"), 40, y0 + 26);
  autoTable(doc, {
    startY: y0 + 38,
    margin: { top: 80, left: 40, right: 40 },
    didDrawPage: (d: any) => {
      if (d.pageNumber > 1) logos.draw(doc as any, logos.f, { top: 16, margin: 40 });
    },
    head: [columns.map((c) => c.header)],
    body: rows.map((r) => columns.map((c) => String(r[c.key] ?? ""))),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: Object.fromEntries(
      columns.map((c, i) => [i, { halign: c.align ?? "left" }]),
    ),
  });
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: title }, columns.map((c) => c.header));
  doc.save(`${filename}.pdf`);
}

// ===== Rateio MPSA — PDF estruturado =====

export type RateioCcRow = {
  cost_center: string;
  qty: number;
  rows: number;
  subtotal: number;
  validado: boolean;
};

export type RateioPdfRow = {
  contrato: string;
  item_contrato: string;     // ex.: "30"
  apropriacao: string;       // código CC, ex.: "P3510005"
  linha_qqp: string;         // ex.: "30.10"
  qty_rateada: number;
  qty_apos_glosa: number;
  conta_contabil: string;
  preco_unitario: number;
  subtotal: number;
  cc_descricao: string;
  validado: boolean;
  observacoes: string;
  kind: "qqp" | "despesa";
};

export type RateioSignature = { nome: string; quando: string } | null;

export type RateioPdfInput = {
  filename: string;
  contratada?: string | null;
  numeroContrato?: string | null;
  competencia?: string | null;
  status?: string | null;
  gerencia?: string | null;
  analista?: string | null;
  periodoInicio?: string | null;
  periodoFim?: string | null;
  /** Marca/cliente no topo-esquerda (ex.: "Hydro", "Lotus"). Quando ausente, oculta. */
  clienteNome?: string | null;
  /** Subtítulo do cliente (ex.: "Mineração Paragominas"). Quando ausente, usa gerência. */
  clienteSubtitulo?: string | null;
  /** Cliente do contrato — define a logo do lado direito do cabeçalho. */
  cliente?: ClienteRef | null;
  rows: RateioPdfRow[];
  totalGeral: number;
  signatures: {
    validacao: RateioSignature;
    fiscal: RateioSignature;
    gestor: RateioSignature;
  };
};

const money = (n: number) =>
  (n ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n: number) =>
  (n ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

// ===== Conversor número → extenso (pt-BR) =====
function numeroPorExtenso(n: number): string {
  const inteiro = Math.floor(Math.abs(n));
  const centavos = Math.round((Math.abs(n) - inteiro) * 100);
  const reais = inteiro === 1 ? "um real" : `${cardinal(inteiro)} reais`;
  if (centavos === 0) return reais;
  const cent = centavos === 1 ? "um centavo" : `${cardinal(centavos)} centavos`;
  return `${reais} e ${cent}`;
}
function cardinal(n: number): string {
  if (n === 0) return "zero";
  const u = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
    "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const d = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const c = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  function ate999(x: number): string {
    if (x === 100) return "cem";
    const cc = Math.floor(x / 100), r = x % 100;
    const dd = Math.floor(r / 10), uu = r % 10;
    const parts: string[] = [];
    if (cc) parts.push(c[cc]);
    if (r < 20 && r > 0) parts.push(u[r]);
    else {
      if (dd) parts.push(d[dd]);
      if (uu) parts.push(u[uu]);
    }
    return parts.join(" e ");
  }
  if (n < 1000) return ate999(n);
  const milhoes = Math.floor(n / 1_000_000);
  const resto1 = n % 1_000_000;
  const milhares = Math.floor(resto1 / 1000);
  const resto2 = resto1 % 1000;
  const parts: string[] = [];
  if (milhoes) parts.push(milhoes === 1 ? "um milhão" : `${ate999(milhoes)} milhões`);
  if (milhares) parts.push(milhares === 1 ? "mil" : `${ate999(milhares)} mil`);
  if (resto2) parts.push(ate999(resto2));
  return parts.join(", ");
}

export async function exportRateioMpsaPDF(input: RateioPdfInput) {
  const [{ jsPDF, autoTable }, logos] = await Promise.all([loadPdf(), faixa(input.cliente)]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 24;

  // ===== Faixa de logos: Norauto à esquerda, cliente à direita =====
  const headTop = logos.draw(doc as any, logos.f, { top: 12, margin: marginX });
  const headH = 78;
  doc.setDrawColor(180);
  doc.setLineWidth(0.5);
  doc.rect(marginX, headTop, pageW - marginX * 2, headH);

  const clienteNome = (input.clienteNome ?? "").trim();
  const clienteSub = (input.clienteSubtitulo ?? input.gerencia ?? "").trim();

  // Coluna esquerda — marca do cliente (dinâmica)
  if (clienteNome) {
    doc.setTextColor(20, 50, 120);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text(clienteNome, marginX + 18, headTop + 36);
    if (clienteSub) {
      doc.setFontSize(7);
      doc.setTextColor(100);
      doc.setFont("helvetica", "normal");
      doc.text(clienteSub, marginX + 18, headTop + 50);
    }
  }

  // Centro — título e subtítulo
  const centerX = pageW / 2;
  doc.setTextColor(20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Boletim de Medição", centerX, headTop + 26, { align: "center" });
  if (clienteSub) {
    doc.setTextColor(200, 0, 0);
    doc.setFontSize(13);
    doc.text(clienteSub, centerX, headTop + 48, { align: "center" });
  }

  // Direita — caixa info
  const infoW = 230;
  const infoX = pageW - marginX - infoW;
  const labelX = infoX + 6;
  const valueX = infoX + 108;
  doc.setDrawColor(200);
  doc.line(infoX, headTop, infoX, headTop + headH);
  const infoRows: [string, string][] = [
    ["DATA IMPRESSÃO:", new Date().toLocaleDateString("pt-BR")],
    ["GERÊNCIA:", input.gerencia ?? "—"],
    ["MEDIÇÃO Nº:", input.competencia ?? "—"],
    ["PERÍODO:", `${input.periodoInicio ?? "—"} a ${input.periodoFim ?? "—"}`],
  ];
  doc.setFontSize(8);
  infoRows.forEach((r, i) => {
    const y = headTop + 14 + i * 16;
    doc.setFillColor(235, 235, 235);
    doc.rect(infoX, y - 11, 100, 14, "F");
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.text(r[0], labelX, y);
    doc.setTextColor(20, 50, 120);
    doc.setFont("helvetica", "bold");
    doc.text(r[1], valueX, y);
    doc.setDrawColor(220);
    doc.line(infoX, y + 3, infoX + infoW, y + 3);
  });

  // Linha extra: Contrato / Contratada / Analista
  const subTop = headTop + headH;
  const subH = 26;
  doc.setDrawColor(180);
  doc.rect(marginX, subTop, pageW - marginX * 2, subH);
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(20);
  doc.text("Contrato N.º", marginX + 6, subTop + 10);
  doc.text("Cliente", marginX + 180, subTop + 10);
  doc.text("ANALISTA CGC", pageW - marginX - infoW + 6, subTop + 10);
  doc.setTextColor(20, 50, 120);
  doc.text(input.numeroContrato ?? "—", marginX + 6, subTop + 22);
  doc.text(input.contratada ?? "—", marginX + 180, subTop + 22);
  doc.text(input.analista ?? "—", pageW - marginX - infoW + 6, subTop + 22);

  // ===== Tabela principal =====
  const head = [[
    "Contrato",
    "Nº Item\nContrato",
    "Apropriação",
    "Linha QQP",
    "Qtd.\nRateada",
    "Qtd. após\nGlosa (SLA)",
    "Conta\nContábil",
    "Preço Unit.",
    "Subtotal",
    "Descrição do Centro de Custo",
    "Validação\ndo CC",
    "Observações",
  ]];

  const body: any[] = input.rows.map((r) => [
    r.contrato,
    r.item_contrato,
    r.apropriacao,
    r.linha_qqp,
    qty(r.qty_rateada),
    qty(r.qty_apos_glosa),
    r.conta_contabil,
    money(r.preco_unitario),
    money(r.subtotal),
    r.cc_descricao,
    {
      content: r.validado ? "Sim" : "Não",
      styles: {
        fillColor: r.validado ? [198, 239, 206] : [255, 199, 206],
        textColor: r.validado ? [0, 97, 0] : [156, 0, 6],
        halign: "center" as const,
        fontStyle: "bold" as const,
      },
    },
    r.observacoes,
  ]);

  // Linha TOTAL GERAL
  body.push([
    { content: "TOTAL GERAL", colSpan: 8, styles: { halign: "right" as const, fontStyle: "bold" as const, fillColor: [205, 220, 235] as [number, number, number] } } as any,
    { content: money(input.totalGeral), styles: { halign: "right" as const, fontStyle: "bold" as const, fillColor: [205, 220, 235] as [number, number, number] } } as any,
    { content: "", colSpan: 3, styles: { fillColor: [205, 220, 235] as [number, number, number] } } as any,
  ]);

  autoTable(doc, {
    startY: subTop + subH,
    head,
    body,
    styles: {
      fontSize: 7,
      cellPadding: 3,
      lineColor: [180, 180, 180],
      lineWidth: 0.3,
      textColor: 20,
    },
    headStyles: {
      fillColor: [70, 70, 70],
      textColor: 255,
      fontStyle: "bold",
      halign: "center",
      fontSize: 7,
    },
    columnStyles: {
      0: { halign: "center", textColor: [20, 50, 120], cellWidth: 55 },
      1: { halign: "center", cellWidth: 42 },
      2: { halign: "center", textColor: [20, 50, 120], cellWidth: 60 },
      3: { halign: "center", cellWidth: 50 },
      4: { halign: "right", textColor: [20, 50, 120], cellWidth: 52 },
      5: { halign: "right", cellWidth: 58 },
      6: { halign: "center", cellWidth: 46 },
      7: { halign: "right", cellWidth: 60 },
      8: { halign: "right", cellWidth: 70 },
      9: { halign: "left", textColor: [20, 50, 120], cellWidth: 95 },
      10: { halign: "center", cellWidth: 50 },
      11: { halign: "left", cellWidth: "auto" },
    },
    margin: { top: 64, left: marginX, right: marginX },
    didDrawPage: (d: any) => {
      if (d.pageNumber > 1) logos.draw(doc as any, logos.f, { top: 12, margin: marginX });
    },
  });

  // ===== Valor por extenso =====
  let y = (doc as any).lastAutoTable.finalY + 10;
  if (y > doc.internal.pageSize.getHeight() - 120) {
    doc.addPage();
    y = 40;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(20);
  const extenso = numeroPorExtenso(input.totalGeral);
  doc.text(
    `Valor da Medição por extenso APÓS SLA(R$): ${extenso}`,
    marginX,
    y,
  );

  // ===== Bloco assinaturas =====
  y += 14;
  const blockH = 80;
  const colW = (pageW - marginX * 2) / 3;
  doc.setDrawColor(180);
  doc.rect(marginX, y, pageW - marginX * 2, blockH);
  doc.line(marginX + colW, y, marginX + colW, y + blockH);
  doc.line(marginX + colW * 2, y, marginX + colW * 2, y + blockH);

  // headers cinza
  doc.setFillColor(225, 225, 225);
  doc.rect(marginX, y, pageW - marginX * 2, 16, "F");
  doc.line(marginX + colW, y, marginX + colW, y + 16);
  doc.line(marginX + colW * 2, y, marginX + colW * 2, y + 16);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(60);
  doc.text("OBS", marginX + colW / 2, y + 11, { align: "center" });
  doc.text("FISCAL CONTRATO", marginX + colW + colW / 2, y + 11, { align: "center" });
  doc.text("GESTOR CONTRATO", marginX + colW * 2 + colW / 2, y + 11, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(20);
  doc.text("Data:", marginX + colW + 6, y + 30);
  doc.text("Data:", marginX + colW * 2 + 6, y + 30);

  // Assinaturas (se já validado/aprovado)
  doc.setFontSize(7);
  doc.setTextColor(60);
  if (input.signatures.fiscal) {
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.text(input.signatures.fiscal.nome, marginX + colW + 6, y + 50);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text(input.signatures.fiscal.quando, marginX + colW + 6, y + 62);
  }
  if (input.signatures.gestor) {
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.text(input.signatures.gestor.nome, marginX + colW * 2 + 6, y + 50);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text(input.signatures.gestor.quando, marginX + colW * 2 + 6, y + 62);
  }

  // Rodapé página
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(140);
    doc.text(
      `Página ${i} de ${pageCount}`,
      pageW - marginX,
      doc.internal.pageSize.getHeight() - 10,
      { align: "right" },
    );
  }

  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Rateio MPSA" });
  doc.save(`${input.filename}.pdf`);
}

