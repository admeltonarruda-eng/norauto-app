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

// ───────── Anexos sem página de índice (O.S.): cada anexo é carregado uma vez, sem páginas em branco nem arquivos repetidos,
// e a referência de página fica no próprio relatório (ex.: "anexo p. 8") e no rodapé carimbado em cada página anexada.
type PdfLib = typeof import("pdf-lib");
export type AnexoPdf = { chave: string; nome: string; dados: ArrayBuffer };
export type AnexoPronto = { chave: string; nome: string; doc: import("pdf-lib").PDFDocument; paginas: number[] };

async function inflar(bytes: Uint8Array): Promise<string> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new TextDecoder("latin1").decode(await new Response(s).arrayBuffer());
}

/** Página sem nada desenhado: sem imagens/formulários e sem operadores de texto, imagem ou pintura de traço/área. */
async function paginaEmBranco(lib: PdfLib, pg: import("pdf-lib").PDFPage): Promise<boolean> {
  const { PDFName, PDFDict, PDFArray, PDFRawStream } = lib;
  const xo = pg.node.Resources()?.lookup(PDFName.of("XObject"));
  if (xo instanceof PDFDict && xo.keys().length) return false;
  const c = pg.node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => pg.doc.context.lookup(r)) : c ? [c] : [];
  let texto = "";
  for (const st of streams) {
    if (!(st instanceof PDFRawStream)) return false;
    const filtro = st.dict.lookup(PDFName.of("Filter"));
    const nome = filtro instanceof PDFArray ? (filtro.size() === 1 ? String(filtro.get(0)) : "multi") : filtro ? String(filtro) : "";
    try {
      if (!nome) texto += new TextDecoder("latin1").decode(st.getContents());
      else if (nome === "/FlateDecode") texto += await inflar(st.getContents());
      else return false;
    } catch { return false; }
  }
  return !/(^|\s)(Tj|TJ|'|"|Do|sh|BI|f\*?|F|S|s|B\*?|b\*?)(?=\s|$)/.test(texto);
}

const hashDe = async (dados: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", dados))).map((b) => b.toString(16).padStart(2, "0")).join("");

/** Carrega os anexos uma vez, descarta arquivos idênticos e páginas em branco. */
export async function prepararAnexos(anexos: AnexoPdf[]) {
  const lib = await import("pdf-lib");
  const prontos: AnexoPronto[] = [];
  const falhas: string[] = [], repetidos: string[] = [];
  const vistos = new Map<string, string>();
  /** Chave de um arquivo repetido → chave do anexo idêntico que ficou (aponta para as mesmas páginas). */
  const alias: Record<string, string> = {};
  let brancas = 0;
  for (const a of anexos) {
    try {
      const h = await hashDe(a.dados);
      if (vistos.has(h)) { repetidos.push(a.nome); alias[a.chave] = vistos.get(h)!; continue; }
      const doc = await lib.PDFDocument.load(a.dados, { ignoreEncryption: true });
      const paginas: number[] = [];
      for (const [i, pg] of doc.getPages().entries()) (await paginaEmBranco(lib, pg)) ? brancas++ : paginas.push(i);
      if (!paginas.length) { brancas -= doc.getPageCount(); falhas.push(`${a.nome} (arquivo sem conteúdo)`); continue; }
      vistos.set(h, a.chave);
      prontos.push({ chave: a.chave, nome: a.nome, doc, paginas });
    } catch { falhas.push(a.nome); }
  }
  return { prontos, falhas, repetidos, brancas, alias };
}

/** Página inicial de cada anexo no PDF final, dado o nº de páginas do relatório. */
export function paginasDosAnexos(paginasRelatorio: number, prontos: Pick<AnexoPronto, "chave" | "paginas">[], alias: Record<string, string> = {}) {
  const ini: Record<string, number> = {};
  let p = paginasRelatorio + 1;
  for (const a of prontos) { ini[a.chave] = p; p += a.paginas.length; }
  for (const [k, v] of Object.entries(alias)) if (ini[v] != null) ini[k] = ini[v];
  return { inicio: ini, total: p - 1 };
}

/** Junta relatório + anexos (sem índice) e carimba um rodapé discreto em cada página anexada. */
export async function juntarAnexos(relatorio: Blob, prontos: AnexoPronto[], rodape: (a: { nome: string; pagina: number; total: number }) => string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const final = await PDFDocument.load(await relatorio.arrayBuffer());
  const fonte = await final.embedFont(StandardFonts.Helvetica);
  const total = final.getPageCount() + prontos.reduce((s, a) => s + a.paginas.length, 0);
  for (const a of prontos) {
    for (const pg of await final.copyPages(a.doc, a.paginas)) {
      final.addPage(pg);
      const t = rodape({ nome: a.nome, pagina: final.getPageCount(), total });
      const txt = t.length > 120 ? `${t.slice(0, 119)}…` : t;
      if (pg.getRotation().angle % 360 !== 0) continue; // página girada: não carimba para não sobrepor o conteúdo
      const cb = pg.getCropBox();
      const w = fonte.widthOfTextAtSize(txt, 6.5);
      const x = cb.x + (cb.width - w) / 2;
      pg.drawRectangle({ x: x - 4, y: cb.y + 4, width: w + 8, height: 10, color: rgb(1, 1, 1), opacity: 0.85 });
      pg.drawText(txt, { x, y: cb.y + 7, size: 6.5, font: fonte, color: rgb(0.45, 0.45, 0.5) });
    }
  }
  return new Blob([(await final.save()) as BlobPart], { type: "application/pdf" });
}
