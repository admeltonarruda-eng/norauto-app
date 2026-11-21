/** PDF da declaração de nada consta, montado a partir do texto salvo (o mesmo que gerou o código de conferência). */
export type DeclaracaoPdf = { texto: string; sha256: string; competencia: string; versao: number; dados: { empresa?: string; empresa_cnpj?: string | null; cliente?: string; cliente_cnpj?: string | null } };

export async function baixarNadaConstaPdf(d: DeclaracaoPdf) {
  const [{ default: jsPDF }, logos] = await Promise.all([import("jspdf"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos({ cnpj: d.dados.cliente_cnpj ?? undefined, nome: d.dados.cliente ?? undefined });
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const M = 60, W = doc.internal.pageSize.getWidth() - M * 2;
  let y = logos.desenharFaixaLogos(doc as never, faixa, { top: 24, margin: M }) + 30;
  const [titulo, ...resto] = d.texto.split("\n\n");
  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text(titulo ?? "", doc.internal.pageSize.getWidth() / 2, y, { align: "center" }); y += 40;
  doc.setFont("helvetica", "normal"); doc.setFontSize(11);
  resto.forEach((p, i) => {
    const linhas = doc.splitTextToSize(p, W) as string[];
    const ultimo = i === resto.length - 1;
    doc.text(linhas, ultimo ? M + W : M, y, { align: ultimo ? "right" : "justify", maxWidth: W, lineHeightFactor: 1.5 });
    y += linhas.length * 16.5 + 18;
  });
  y += 60;
  const cx = doc.internal.pageSize.getWidth() / 2;
  doc.line(cx - 130, y, cx + 130, y);
  doc.text(d.dados.empresa ?? "", cx, y + 16, { align: "center" });
  if (d.dados.empresa_cnpj) doc.text(`CNPJ: ${d.dados.empresa_cnpj}`, cx, y + 32, { align: "center" });
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Competência ${d.competencia} · versão ${d.versao} · conferência SHA-256 ${d.sha256}`, M, doc.internal.pageSize.getHeight() - 30);
  doc.save(`Declaracao_Nada_Consta_${(d.dados.cliente ?? "cliente").replace(/[^\w]+/g, "_")}_${d.competencia}_v${d.versao}.pdf`);
}
