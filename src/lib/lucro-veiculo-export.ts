// PDF/Excel do lucro × custo por veículo — mesma conta da tela (lucro-veiculo).
import type { CelulaMes } from "./lucro-veiculo";
type Linha = { placa: string; modelo?: string | null; meses: CelulaMes[]; total: CelulaMes };
const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 }));
const NAVY: [number, number, number] = [37, 38, 122];

export async function pdfLucroVeiculos(d: { ano: number; contrato: string | null; contractId: string | null; linhas: Linha[]; serie: CelulaMes[] }): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(d.contractId ? { contractId: d.contractId } : null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const topo = () => { logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: 28, altura: 30 }); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(`Lucro × custo por veículo · ${d.ano}${d.contrato ? ` · ${d.contrato}` : ""}`, W / 2, 34, { align: "center" }); };
  topo();
  autoTable(doc, { startY: 60, margin: { left: 28, right: 28, top: 56 }, head: [["Mês", "Locação", "Reembolso", "Receita", "Combustível", "O.S.", "Pneus", "Alinhamento", "Depreciação", "Custo", "Lucro"]],
    body: d.serie.map((s) => [s.mes, brl(s.locacao), brl(s.reembolso), brl(s.receita), brl(s.combustivel), brl(s.os), brl(s.pneus), brl(s.alinhamento), brl(s.depreciacao), brl(s.custo), brl(s.lucro)]),
    styles: { fontSize: 7, halign: "right" }, headStyles: { fillColor: NAVY }, didDrawPage: topo });
  autoTable(doc, { margin: { left: 28, right: 28, top: 56 }, head: [["Placa", "Modelo", "Receita no ano", "Custo no ano", "Lucro no ano", "Margem"]],
    body: d.linhas.map((l) => [l.placa, l.modelo ?? "—", brl(l.total.receita), brl(l.total.custo), brl(l.total.lucro), l.total.receita ? `${((l.total.lucro ?? 0) / l.total.receita * 100).toFixed(1)}%` : "—"]),
    styles: { fontSize: 7 }, headStyles: { fillColor: NAVY }, didDrawPage: topo });
  return doc.output("blob");
}

export async function excelLucroVeiculos(d: { ano: number; linhas: Linha[]; serie: CelulaMes[] }): Promise<Blob> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const cab = ["Locação", "Reembolso", "Receita", "Combustível", "O.S.", "Pneus", "Alinhamento", "Depreciação", "Custo", "Lucro"] as const;
  const k = ["locacao", "reembolso", "receita", "combustivel", "os", "pneus", "alinhamento", "depreciacao", "custo", "lucro"] as const;
  const s = wb.addWorksheet(`Mensal ${d.ano}`); s.addRow(["Mês", ...cab]).font = { bold: true };
  d.serie.forEach((c) => s.addRow([c.mes, ...k.map((x) => c[x])]));
  const v = wb.addWorksheet("Por veículo"); v.addRow(["Placa", "Modelo", "Mês", ...cab]).font = { bold: true };
  for (const l of d.linhas) for (const c of [...l.meses, l.total]) v.addRow([l.placa, l.modelo ?? "", c.mes, ...k.map((x) => c[x])]);
  for (const ws of [s, v]) ws.eachRow((r, i) => { if (i > 1) r.eachCell((c) => { if (typeof c.value === "number") c.numFmt = "#,##0.00"; }); });
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
