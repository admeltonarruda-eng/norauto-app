// Junta o relatório gerado (jsPDF) com PDFs anexos (ex.: DANFEs das notas) num arquivo só. Roda no navegador.
export async function anexarPdfs(relatorio: Blob, anexos: { nome: string; dados: ArrayBuffer }[]): Promise<{ blob: Blob; falhas: string[] }> {
  const { PDFDocument } = await import("pdf-lib");
  const final = await PDFDocument.load(await relatorio.arrayBuffer());
  const falhas: string[] = [];
  for (const a of anexos) {
    try {
      const doc = await PDFDocument.load(a.dados, { ignoreEncryption: true });
      const paginas = await final.copyPages(doc, doc.getPageIndices());
      paginas.forEach((pg) => final.addPage(pg));
    } catch { falhas.push(a.nome); }
  }
  const bytes = await final.save();
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), falhas };
}
