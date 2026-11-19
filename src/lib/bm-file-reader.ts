/**
 * Lê o arquivo do boletim no navegador e devolve texto e/ou imagens para a IA.
 * PDF com texto → texto; PDF escaneado → imagens das primeiras páginas;
 * planilha → texto tabulado; imagem → reduzida para JPEG.
 */
import type { PdfTextItem } from "@/lib/norauto-bmm-pdf";

export type BmFileContent = { text: string | null; images: string[] };

const MAX_PAGES_AS_IMAGE = 4;

async function imageFileToJpeg(file: Blob, maxSide = 2000): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function loadPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
}

/** Textos do PDF com posição (x, y) por página, para leitores de modelos fixos como o BMM Norauto. */
export async function readPdfTextItems(file: File, maxPages = 30): Promise<PdfTextItem[]> {
  const doc = await loadPdf(file);
  const out: PdfTextItem[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    for (const it of tc.items as Array<{ str?: string; transform?: number[] }>) {
      if (!it.str?.trim() || !it.transform) continue;
      out.push({ page: p, x: it.transform[4], y: it.transform[5], s: it.str });
    }
  }
  return out;
}

/** Linhas de texto do PDF (cada linha = células da esquerda para a direita), para leitores determinísticos como a DANFE. */
export async function readPdfLines(file: Blob, maxPages = 10): Promise<string[][]> {
  const doc = await loadPdf(file as File);
  const out: string[][] = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of tc.items as Array<{ str?: string; transform?: number[] }>) {
      if (!it.str?.trim() || !it.transform) continue;
      const y = Math.round(it.transform[5]);
      const arr = rows.get(y) ?? [];
      arr.push({ x: it.transform[4], s: it.str.trim() });
      rows.set(y, arr);
    }
    for (const [, arr] of [...rows.entries()].sort((a, b) => b[0] - a[0])) out.push(arr.sort((a, b) => a.x - b.x).map((c) => c.s));
  }
  return out;
}

async function readPdf(file: File, maxImagePages = MAX_PAGES_AS_IMAGE): Promise<BmFileContent> {
  const doc = await loadPdf(file);
  const parts: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    // Agrupa por linha (coordenada Y) para preservar a leitura de tabelas.
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of tc.items as Array<{ str: string; transform: number[] }>) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5]);
      const arr = rows.get(y) ?? [];
      arr.push({ x: it.transform[4], s: it.str });
      rows.set(y, arr);
    }
    const lines = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, arr]) => arr.sort((a, b) => a.x - b.x).map((c) => c.s).join(" | "));
    parts.push(`--- Página ${p} ---\n${lines.join("\n")}`);
  }
  const text = parts.join("\n\n");
  const letters = text.replace(/[^A-Za-z0-9]/g, "").length;
  const images: string[] = [];
  // Sempre envia a 1ª página como imagem (layout ajuda a IA); escaneados enviam até 4.
  const pagesAsImage = letters < 200 ? Math.min(doc.numPages, maxImagePages) : 1;
  for (let p = 1; p <= pagesAsImage; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    images.push(canvas.toDataURL("image/jpeg", 0.8));
  }
  return { text: letters >= 200 ? text : null, images };
}

async function readSpreadsheet(file: File): Promise<BmFileContent> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out: string[] = [];
  wb.eachSheet((ws) => {
    out.push(`--- Aba: ${ws.name} ---`);
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v) => {
        if (v == null) return "";
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (typeof v === "object") {
          const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
          if (o.result !== undefined) return String(o.result instanceof Date ? o.result.toISOString().slice(0, 10) : o.result);
          if (o.richText) return o.richText.map((r) => r.text).join("");
          if (o.text !== undefined) return String(o.text);
        }
        return String(v);
      });
      if (vals.some((v) => v.trim())) out.push(vals.join(" | "));
    });
  });
  return { text: out.join("\n").slice(0, 150_000), images: [] };
}

/** `maxImagePages`: quantas páginas de um PDF escaneado viram imagem (padrão 4). */
export async function readBmFile(file: File, opts: { maxImagePages?: number } = {}): Promise<BmFileContent> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return readPdf(file, opts.maxImagePages);
  if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) return readSpreadsheet(file);
  if (name.endsWith(".csv") || name.endsWith(".txt")) return { text: (await file.text()).slice(0, 150_000), images: [] };
  if (file.type.startsWith("image/")) return { text: null, images: [await imageFileToJpeg(file)] };
  throw new Error("Formato não suportado. Envie PDF, Excel (.xlsx), CSV ou foto do boletim.");
}

/** Páginas do PDF como linhas de células com posição x (para leitores por coluna, ex.: folha analítica e comprovantes). */
export async function readPdfPagesCells(file: Blob, maxPages = 400): Promise<{ x: number; s: string }[][][]> {
  const doc = await loadPdf(file as File);
  const out: { x: number; s: string }[][][] = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of tc.items as Array<{ str?: string; transform?: number[] }>) {
      if (!it.str?.trim() || !it.transform) continue;
      const y = Math.round(it.transform[5]);
      const arr = rows.get(y) ?? [];
      arr.push({ x: Math.round(it.transform[4]), s: it.str.trim() });
      rows.set(y, arr);
    }
    out.push([...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, a]) => a.sort((m, n) => m.x - n.x)));
  }
  return out;
}
