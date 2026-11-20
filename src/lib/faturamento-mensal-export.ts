// PDF e Excel do Faturamento por contrato e mês (gerados no navegador). Cálculos só em faturamento-mensal.
import { FONTE_LABEL, totaisPorMes, type FonteMes, type LinhaContratoFat } from "./faturamento-mensal";

export type DadosFatMensal = { meses: string[]; linhas: LinhaContratoFat[]; detalhe: LinhaContratoFat | null };

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const mesCurto = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const mil = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—");
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const MARCA: Record<FonteMes, string> = { nf: "", nf_estimada: "*", medicao: "m", referencia: "r", sem_valor: "" };
const NAVY: [number, number, number] = [37, 38, 122];

export async function gerarPdfFatMensal(d: DadosFatMensal): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const c = d.detalhe?.contrato;
  const faixa = await logos.prepararFaixaLogos(c ? { contractId: c.id, cnpj: c.cnpj, nome: c.contratada } : null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const H = doc.internal.pageSize.getHeight(); const M = 28;
  logos.desenharFaixaLogos(doc, faixa, { top: 12, margin: M, altura: 28 });
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY);
  doc.text("Faturamento por contrato e mês", M, 60);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(60);
  doc.text(`Período: ${mesCurto(d.meses[0])} a ${mesCurto(d.meses[d.meses.length - 1])} · valores em R$ · para comparar com a Repactuação de combustível`, M, 74);
  doc.text("Sem marca = NF emitida · * = NF com valor estimado pela referência · m = medição · r = referência mensal (ainda sem NF/medição)", M, 85);

  if (d.detalhe) {
    const l = d.detalhe;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
    doc.text(`${l.contrato.contratada} · Contrato ${l.contrato.numero_contrato}`, M, 104);
    autoTable(doc, {
      startY: 110, margin: { left: M, right: M },
      head: [["Mês", "NFs", "Faturado NF", "NF estimada", "Medido", "Referência", "Valor considerado", "Origem", "Combustível", "% comb."]],
      body: [
        ...l.meses.map((m) => [mesCurto(m.mes), m.nfs || "—", brl(m.nfValor || null), brl(m.nfEstimado || null), brl(m.medido || null), brl(m.referencia || null), brl(m.considerado), FONTE_LABEL[m.fonte], brl(m.combustivel || null), pct(m.pctCombustivel)]),
        ["Total", "", brl(l.totalNf), "", "", "", brl(l.totalConsiderado), "", brl(l.totalCombustivel), pct(l.pctCombustivel)],
      ],
      styles: { fontSize: 7.5, cellPadding: 2.5 }, headStyles: { fillColor: NAVY },
      columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6, 8, 9].map((i) => [i, { halign: "right" as const }])),
      didParseCell: (h) => { if (h.section === "body" && h.row.index === l.meses.length) h.cell.styles.fontStyle = "bold"; },
    });
    doc.addPage(); logos.desenharFaixaLogos(doc, faixa, { top: 12, margin: M, altura: 28 });
  }

  const tot = totaisPorMes(d.linhas, d.meses);
  const totalGeral = d.linhas.reduce((s, l) => s + l.totalConsiderado, 0);
  const combGeral = d.linhas.reduce((s, l) => s + l.totalCombustivel, 0);
  autoTable(doc, {
    startY: d.detalhe ? 52 : 94, margin: { left: M, right: M, top: 50 },
    head: [["Contrato / cliente", ...d.meses.map(mesCurto), "Total 12m", "Combust.", "%"]],
    body: [
      ...d.linhas.map((l) => [`${l.contrato.numero_contrato} · ${l.contrato.contratada}`.slice(0, 46), ...l.meses.map((m) => `${mil(m.considerado)}${m.considerado ? MARCA[m.fonte] : ""}`), mil(l.totalConsiderado), mil(l.totalCombustivel), pct(l.pctCombustivel)]),
      ["Total", ...tot.map((t) => mil(t.considerado)), mil(totalGeral), mil(combGeral), pct(totalGeral > 0 ? combGeral / totalGeral : null)],
    ],
    styles: { fontSize: 6.3, cellPadding: 1.8 }, headStyles: { fillColor: NAVY, fontSize: 6.5 },
    columnStyles: Object.fromEntries([...d.meses.map((_, i) => i + 1), d.meses.length + 1, d.meses.length + 2, d.meses.length + 3].map((i) => [i, { halign: "right" as const }])),
    didParseCell: (h) => { if (h.section === "body" && h.row.index === d.linhas.length) h.cell.styles.fontStyle = "bold"; },
  });
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(120); doc.text(`Norauto Gestão · gerado em ${new Date().toLocaleString("pt-BR")} · página ${i} de ${total}`, M, H - 14); }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Faturamento mensal" });
  return doc.output("blob");
}

export async function gerarExcelFatMensal(d: DadosFatMensal): Promise<Blob> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const cab = (ws: import("exceljs").Worksheet, row: number, cols: string[], larg: number[]) => {
    const r = ws.getRow(row);
    cols.forEach((c, i) => { const cell = r.getCell(i + 1); cell.value = c; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
    larg.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  };
  const mx = wb.addWorksheet("Por contrato x mês", { views: [{ state: "frozen", xSplit: 2, ySplit: 3 }] });
  mx.getCell("A1").value = `Faturamento por contrato e mês · ${mesCurto(d.meses[0])} a ${mesCurto(d.meses[d.meses.length - 1])} (valor considerado: NF → medição → referência mensal)`;
  mx.getCell("A1").font = { bold: true, size: 12 };
  cab(mx, 3, ["Contrato", "Cliente", ...d.meses.map(mesCurto), "Total 12m (R$)", "Combustível 12m (R$)", "% combustível", "Meses com NF", "Meses estimados"], [16, 40, ...d.meses.map(() => 13), 16, 18, 13, 12, 14]);
  d.linhas.forEach((l, i) => {
    const r = mx.getRow(4 + i);
    r.values = [l.contrato.numero_contrato, l.contrato.contratada, ...l.meses.map((m) => m.considerado), l.totalConsiderado, l.totalCombustivel, l.pctCombustivel, l.mesesPorFonte.nf + l.mesesPorFonte.nf_estimada, l.mesesPorFonte.referencia];
    for (let c = 3; c <= d.meses.length + 4; c++) r.getCell(c).numFmt = "#,##0.00";
    r.getCell(d.meses.length + 5).numFmt = "0.00%";
    l.meses.forEach((m, j) => { if (m.fonte === "referencia" || m.fonte === "nf_estimada") r.getCell(3 + j).font = { italic: true, color: { argb: "FF7A7A7A" } }; });
  });
  const tot = totaisPorMes(d.linhas, d.meses);
  const rt = mx.getRow(4 + d.linhas.length);
  const tg = d.linhas.reduce((s, l) => s + l.totalConsiderado, 0); const cg = d.linhas.reduce((s, l) => s + l.totalCombustivel, 0);
  rt.values = ["Total", "", ...tot.map((t) => t.considerado), tg, cg, tg > 0 ? cg / tg : null];
  rt.font = { bold: true };
  for (let c = 3; c <= d.meses.length + 4; c++) rt.getCell(c).numFmt = "#,##0.00";
  rt.getCell(d.meses.length + 5).numFmt = "0.00%";
  mx.getCell(`A${6 + d.linhas.length}`).value = "Em itálico cinza: mês ainda sem NF ou medição (valor pela referência mensal das frentes) ou NF sem valor informado.";

  const dt = wb.addWorksheet("Detalhe mês a mês", { views: [{ state: "frozen", ySplit: 1 }] });
  cab(dt, 1, ["Contrato", "Cliente", "Mês", "NFs", "Faturado NF (R$)", "NF estimada (R$)", "Medido (R$)", "Referência (R$)", "Valor considerado (R$)", "Origem", "Combustível (R$)", "% combustível"], [16, 40, 10, 6, 16, 16, 14, 14, 18, 30, 16, 13]);
  let y = 2;
  for (const l of d.linhas) for (const m of l.meses) {
    const r = dt.getRow(y++);
    r.values = [l.contrato.numero_contrato, l.contrato.contratada, mesCurto(m.mes), m.nfs, m.nfValor, m.nfEstimado, m.medido, m.referencia, m.considerado, FONTE_LABEL[m.fonte], m.combustivel, m.pctCombustivel];
    [5, 6, 7, 8, 9, 11].forEach((c) => (r.getCell(c).numFmt = "#,##0.00")); r.getCell(12).numFmt = "0.00%";
  }
  dt.autoFilter = { from: { row: 1, column: 1 }, to: { row: y - 1, column: 12 } };
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Faturamento mensal" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
