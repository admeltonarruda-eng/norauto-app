// PDF do painel no padrão Norauto (logo à esquerda, faixa azul, rodapé com data e página).
const NAVY: [number, number, number] = [37, 38, 122];
export interface SecaoPdf { titulo: string; cab: string[]; linhas: (string | number)[][] }
export async function gerarPdfPainel(titulo: string, subtitulo: string, secoes: SecaoPdf[]): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("../client-logo")]);
  const faixa = await logos.prepararFaixaLogos(null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), hoje = new Date();
  const topo = () => {
    logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: 28, altura: 30 });
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(titulo, W / 2, 28, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60); doc.text(subtitulo, W / 2, 41, { align: "center", maxWidth: W - 360 });
  };
  const rodape = () => { doc.setFontSize(7); doc.setTextColor(120); doc.text(`Norauto Gestão · Revisão de Preço por Litro · gerado em ${hoje.toLocaleString("pt-BR")} · página ${doc.getNumberOfPages()}`, 28, H - 16); };
  topo();
  let y = 62;
  for (const s of secoes) {
    if (y > H - 120) { doc.addPage(); topo(); y = 62; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(s.titulo, 28, y); 
    autoTable(doc, { startY: y + 6, margin: { left: 28, right: 28, top: 58, bottom: 28 }, head: [s.cab], body: s.linhas.length ? s.linhas : [["Sem dados no período"]], styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY }, didDrawPage: () => { topo(); rodape(); } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;
  }
  return doc.output("blob");
}
