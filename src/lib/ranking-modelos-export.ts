// PDF do ranking por modelo e do histórico de abastecimentos de um veículo (dados já calculados por ranking-modelos).
import type { AlertaConsumo, ModeloRank } from "./ranking-modelos";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 32;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const fd = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

export type HistoricoPdf = { placa: string; modelo: string; mediaPlaca: number | null; mediaModelo: number | null; linhas: { data: string; combustivel: string | null; litros: number; valor_total: number; km: number | null; rodado: number | null; kml: number | null; posto: string | null }[] };

export async function gerarPdfMedias(o: { periodo: string; ranking?: ModeloRank[]; alertas?: AlertaConsumo[]; historico?: HistoricoPdf }): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  let y = 76;
  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text("Médias de consumo — abastecimento", M, y); y += 16;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`${o.periodo} · Emitido em ${new Date().toLocaleString("pt-BR")}`, M, y); y += 14;

  if (o.alertas?.length) {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: [180, 30, 30] },
      head: [["Alerta", "Placa", "Modelo", "km/l veículo", "km/l modelo", "Diferença"]],
      body: o.alertas.map((a) => [a.tipo === "abaixo" ? "Consumo muito alto" : "Consumo muito baixo", a.placa, a.modelo, n(a.kml, 2), n(a.kmlModelo, 2), `${a.pct > 0 ? "+" : ""}${n(a.pct, 1)}%`]),
      didParseCell: (d) => { if (d.section === "body" && d.column.index === 5) d.cell.styles.textColor = o.alertas![d.row.index]!.tipo === "abaixo" ? [190, 0, 0] : [180, 120, 0]; },
    });
    y = lastY() + 14;
  }
  if (o.ranking) {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["#", "Modelo", "Veículos", "km/l", "Volume (L)", "Média/mês (L)", "Meses", "Km rodado", "Gasto", "Abast."]],
      body: o.ranking.map((r, i) => [`${i + 1}º`, r.modelo, r.veiculos, n(r.kml, 2), n(r.litros), n(r.litrosMes), r.meses, r.km ? n(r.km) : "—", brl(r.valor), r.abastecimentos]),
    });
    y = lastY() + 18;
  }
  if (o.historico) {
    const h = o.historico;
    if (o.ranking) { doc.addPage(); y = 76; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    doc.text(`Histórico do veículo ${h.placa} — ${h.modelo}`, M, y); y += 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(`Média do veículo: ${h.mediaPlaca == null ? "—" : n(h.mediaPlaca, 2) + " km/l"} · Média do modelo: ${h.mediaModelo == null ? "—" : n(h.mediaModelo, 2) + " km/l"} · ${h.linhas.length} abastecimento(s)`, M, y); y += 8;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["Data", "Produto", "Litros", "Valor", "Km", "Rodado", "km/l", "Posto"]],
      body: h.linhas.map((l) => [fd(l.data), l.combustivel ?? "—", n(Number(l.litros), 1), brl(Number(l.valor_total)), n(l.km), n(l.rodado), n(l.kml, 2), l.posto ?? "—"]),
    });
  }
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); logos.desenharFaixaLogos(doc as never, faixa, { top: 14, margin: M });
    doc.setFontSize(8); doc.text(`Página ${p} de ${total}`, doc.internal.pageSize.getWidth() - M, doc.internal.pageSize.getHeight() - 16, { align: "right" });
  }
  return doc.output("blob");
}
