// Junta o relatório gerado (jsPDF) com PDFs anexos (ex.: DANFEs das notas) num arquivo só. Roda no navegador.
// Com `capa`, insere antes dos anexos uma página de índice ("Anexo — ...") com a página onde começa cada documento.
export type CapaAnexos = { titulo: string; subtitulo?: string; descricoes?: Record<string, string>; totais?: { rotulo: string; valor: string }[] };

export async function anexarPdfs(
  relatorio: Blob,
  anexos: { nome: string; dados: ArrayBuffer }[],
  capa?: CapaAnexos,
): Promise<{ blob: Blob; falhas: string[]; anexados: number }> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const final = await PDFDocument.load(await relatorio.arrayBuffer());
  const falhas: string[] = [];
  const carregados: { nome: string; doc: Awaited<ReturnType<typeof PDFDocument.load>> }[] = [];
  for (const a of anexos) {
    try { carregados.push({ nome: a.nome, doc: await PDFDocument.load(a.dados, { ignoreEncryption: true }) }); }
    catch { falhas.push(a.nome); }
  }

  if (capa && carregados.length) {
    const [w, h] = [595.28, 841.89];
    const fonte = await final.embedFont(StandardFonts.Helvetica);
    const negrito = await final.embedFont(StandardFonts.HelveticaBold);
    const porPagina = capa.totais?.length ? 30 : 34;
    const paginasIndice = Math.max(1, Math.ceil(carregados.length / porPagina));
    let inicio = final.getPageCount() + paginasIndice + 1;
    const linhas = carregados.map((c) => { const l = { nome: c.nome, pagina: inicio }; inicio += c.doc.getPageCount(); return l; });
    for (let p = 0; p < paginasIndice; p++) {
      const pg = final.addPage([w, h]);
      let y = h - 60;
      pg.drawText(p === 0 ? capa.titulo : `${capa.titulo} (continuação)`, { x: 50, y, size: 16, font: negrito, color: rgb(0.1, 0.15, 0.35) });
      y -= 22;
      if (p === 0 && capa.subtitulo) { pg.drawText(capa.subtitulo, { x: 50, y, size: 10, font: fonte, color: rgb(0.35, 0.35, 0.4), maxWidth: w - 100, lineHeight: 13 }); y -= 34; }
      if (p === 0 && capa.totais?.length) {
        const alt = capa.totais.length * 15 + 10;
        const topo = y + 4;
        pg.drawRectangle({ x: 50, y: topo - alt, width: w - 100, height: alt, color: rgb(0.96, 0.97, 1), borderColor: rgb(0.72, 0.75, 0.86), borderWidth: 0.7 });
        let ty = topo - 15;
        for (const t of capa.totais) {
          pg.drawText(t.rotulo, { x: 62, y: ty, size: 9.5, font: fonte, color: rgb(0.25, 0.28, 0.4) });
          const larg = negrito.widthOfTextAtSize(t.valor, 9.5);
          pg.drawText(t.valor, { x: w - 62 - larg, y: ty, size: 9.5, font: negrito, color: rgb(0.1, 0.15, 0.35) });
          ty -= 15;
        }
        y = topo - alt - 20;
      }
      pg.drawText("Documento", { x: 50, y, size: 10, font: negrito });
      pg.drawText("Página", { x: w - 100, y, size: 10, font: negrito });
      y -= 6;
      pg.drawLine({ start: { x: 50, y }, end: { x: w - 50, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
      y -= 16;
      for (const l of linhas.slice(p * porPagina, (p + 1) * porPagina)) {
        const desc = capa.descricoes?.[l.nome];
        const texto = desc ? `${l.nome} — ${desc}` : l.nome;
        pg.drawText(texto.length > 95 ? `${texto.slice(0, 94)}…` : texto, { x: 50, y, size: 9.5, font: fonte });
        pg.drawText(String(l.pagina), { x: w - 100, y, size: 9.5, font: fonte });
        y -= 19;
      }
    }
  }

  for (const c of carregados) {
    const paginas = await final.copyPages(c.doc, c.doc.getPageIndices());
    paginas.forEach((pg) => final.addPage(pg));
  }
  const bytes = await final.save();
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), falhas, anexados: carregados.length };
}
