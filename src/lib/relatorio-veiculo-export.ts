// PDF e Excel do relatório mensal por veículo (gerados no navegador). Cálculos só em relatorio-veiculo.
import { SITUACAO_VEICULO, totaisRelatorioVeiculos, type LinhaVeiculo } from "./relatorio-veiculo";

export type DadosRelatorioVeiculos = { mes: string; filial: string | null; linhas: (LinhaVeiculo & { modelo: string | null; contrato: string | null })[]; faturas: string[] };

const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mesBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const NAVY: [number, number, number] = [37, 38, 122];
const ROSA: [number, number, number] = [253, 226, 226];

export async function gerarPdfRelatorioVeiculos(d: DadosRelatorioVeiculos): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const t = totaisRelatorioVeiculos(d.linhas);
  const topo = () => {
    logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: 28, altura: 30 });
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
    doc.text(`Relatório mensal por veículo · ${mesBr(d.mes)}`, W / 2, 30, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60);
    doc.text(`${d.filial ?? "Todas as filiais"} · Fechamentos do posto: ${d.faturas.length ? d.faturas.join("; ") : "nenhuma fatura importada no mês"}`, W / 2, 42, { align: "center", maxWidth: W - 260 });
  };
  topo();
  doc.setFontSize(9); doc.setTextColor(0);
  doc.text(`${t.veiculos} veículos · ${n(t.km)} km rodados · ${n(t.litros, 1)} L · ${brl(t.valor)} · km/l ${n(t.kml, 2)} · km/L Arla ${n(t.kmlArla, 0)} · R$/km ${t.custoKm == null ? "—" : n(t.custoKm, 2)} · Sistema nos postos ${brl(t.sistemaNoPosto)} × Posto ${brl(t.posto)} (dif. ${brl(t.difValor)})`, 28, 62);
  autoTable(doc, {
    startY: 70, margin: { left: 28, right: 28, top: 56 },
    head: [["Placa", "Modelo", "Contrato", "Abast.", "Km inicial", "Km final", "Km rodados", "Litros", "Valor", "R$/L", "km/l", "km/L Arla", "R$/km", "Sistema no posto", "Fechamento do posto", "Dif. R$", "Situação"]],
    body: d.linhas.map((l) => [l.placa, l.modelo ?? "—", l.contrato ?? "—", l.abastecimentos, n(l.kmInicial), n(l.kmFinal), `${n(l.kmRodado)}${l.kmAConferir ? " *" : ""}`, n(l.litros, 1), brl(l.valor),
      l.precoMedio == null ? "—" : n(l.precoMedio, 3), n(l.kml, 2), n(l.kmlArla, 0), l.custoKm == null ? "—" : n(l.custoKm, 2),
      l.sistemaNoPosto.valor ? `${n(l.sistemaNoPosto.litros, 1)} L · ${brl(l.sistemaNoPosto.valor)}` : "—",
      l.posto.valor ? `${n(l.posto.litros, 1)} L · ${brl(l.posto.valor)}` : "—", l.difValor ? brl(l.difValor) : "—", SITUACAO_VEICULO[l.situacao]]),
    styles: { fontSize: 6.5, cellPadding: 2 }, headStyles: { fillColor: NAVY, fontSize: 6.5 },
    columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" }, 9: { halign: "right" }, 10: { halign: "right" }, 11: { halign: "right" }, 12: { halign: "right" }, 15: { halign: "right" } },
    didParseCell: (c) => { if (c.section === "body") { const l = d.linhas[c.row.index]; if (l && l.situacao !== "confere" && l.situacao !== "sem_fatura") c.cell.styles.fillColor = ROSA; } },
    didDrawPage: () => { topo(); doc.setFontSize(7); doc.setTextColor(120); doc.text(`Norauto Gestão · gerado em ${new Date().toLocaleString("pt-BR")} · página ${doc.getNumberOfPages()}`, 28, doc.internal.pageSize.getHeight() - 16); },
  });
  if (t.kmAConferir) { doc.setFontSize(7); doc.setTextColor(150, 0, 0); doc.text(`* Hodômetro a conferir em ${t.kmAConferir} veículo(s): leituras fora da sequência foram descartadas.`, 28, Math.min((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12, doc.internal.pageSize.getHeight() - 26)); }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Relatório do veículo" });
  return doc.output("blob");
}

export async function gerarExcelRelatorioVeiculos(d: DadosRelatorioVeiculos): Promise<Blob> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Veículos ${d.mes}`, { views: [{ state: "frozen", ySplit: 3 }] });
  ws.getCell("A1").value = `Relatório mensal por veículo · ${mesBr(d.mes)} · ${d.filial ?? "Todas as filiais"}`;
  ws.getCell("A1").font = { bold: true, size: 12 };
  ws.getCell("A2").value = `Fechamentos do posto: ${d.faturas.join("; ") || "nenhuma fatura importada no mês"}`;
  const cab = ["Placa", "Modelo", "Contrato", "Abastecimentos", "Km inicial", "Km final", "Km rodados", "Litros", "Valor (R$)", "R$/litro", "km/l", "km/L Arla", "R$/km",
    "Sistema no posto (L)", "Sistema no posto (R$)", "Fechamento do posto (L)", "Fechamento do posto (R$)", "Dif. litros", "Dif. R$", "Situação", "Hodômetro"];
  const hr = ws.getRow(3);
  cab.forEach((c, i) => { const cell = hr.getCell(i + 1); cell.value = c; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
  [10, 22, 18, 8, 11, 11, 11, 10, 13, 9, 8, 10, 8, 12, 14, 12, 14, 10, 11, 24, 30].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  d.linhas.forEach((l, i) => {
    const r = ws.getRow(4 + i);
    r.values = [l.placa, l.modelo ?? "", l.contrato ?? "", l.abastecimentos, l.kmInicial, l.kmFinal, l.kmRodado, l.litros, l.valor, l.precoMedio, l.kml, l.kmlArla, l.custoKm,
      l.sistemaNoPosto.litros, l.sistemaNoPosto.valor, l.posto.litros, l.posto.valor, l.difLitros, l.difValor, SITUACAO_VEICULO[l.situacao], l.kmAConferir ? `a conferir (${l.kmDescartados} leitura(s) descartada(s))` : "ok"];
    [5, 6, 7].forEach((c) => (r.getCell(c).numFmt = "#,##0"));
    [8, 14, 16, 18].forEach((c) => (r.getCell(c).numFmt = "#,##0.00"));
    [9, 15, 17, 19].forEach((c) => (r.getCell(c).numFmt = "#,##0.00;(#,##0.00);-"));
    r.getCell(10).numFmt = "#,##0.000"; r.getCell(11).numFmt = "#,##0.00"; r.getCell(12).numFmt = "#,##0"; r.getCell(13).numFmt = "#,##0.00";
    if (l.situacao !== "confere" && l.situacao !== "sem_fatura") for (let c = 1; c <= cab.length; c++) r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE2E2" } };
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + d.linhas.length, column: cab.length } };
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Relatório do veículo" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
