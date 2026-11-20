/** Função única de exportação de dados (Excel, PDF, CSV): o que está na tela, com o cabeçalho do contrato de relatório,
 *  nome padrão e formatos da interface. Mesma tela exportada duas vezes no mesmo minuto gera arquivos idênticos. */
import { AUSENTE, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { nomeArquivo } from "@/lib/relatorio-contrato";
import { aplicarContratoExcel, aplicarContratoPdf, contextoCompleto, envolverCsv } from "@/lib/relatorio-contexto";
import type { ClienteRef } from "@/lib/client-logo";

export type TipoValor = "texto" | "numero" | "moeda" | "data" | "datahora" | "percentual";
export type ColunaExport<T = Record<string, unknown>> = {
  titulo: string; chave?: string; valor?: (l: T) => unknown; tipo?: TipoValor; casas?: number;
  /** Coluna oculta na tela: só sai com `incluirOcultas`. */
  oculta?: boolean; alinhamento?: "left" | "right";
};
export type FormatoExport = "xlsx" | "pdf" | "csv";
export type OpcoesExport<T> = {
  assunto: string; titulo?: string; modulo?: string; periodo?: string | null; filtros?: string[];
  colunas: ColunaExport<T>[]; linhas: readonly T[]; formato: FormatoExport; incluirOcultas?: boolean;
  cliente?: ClienteRef | null;
  /** Só PDF: tabelas adicionais após a principal (ex.: itens que compõem cada indicador). */
  secoes?: { titulo: string; colunas: ColunaExport<any>[]; linhas: readonly any[] }[];
  /** Nome legado só para compatibilidade; o arquivo sempre segue o padrão. */ arquivo?: string;
};

const fmtD = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const fmtDH = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Formata como a interface: R$ 2–3 casas, números pt-BR, datas dd/mm/aaaa, ausente "—". */
export function formatarValor(v: unknown, tipo: TipoValor = "texto", casas?: number): string {
  if (v == null || v === "") return AUSENTE;
  switch (tipo) {
    case "moeda": return formatMoney(Number(v));
    case "numero": return formatNumber(Number(v), casas ?? (Number.isInteger(Number(v)) ? 0 : 2));
    case "percentual": return formatPercent(Number(v), casas ?? 1);
    case "data": { const s = String(v); const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T12:00:00Z") : new Date(s); return Number.isNaN(+d) ? s : fmtD.format(d); }
    case "datahora": { const d = new Date(String(v)); return Number.isNaN(+d) ? String(v) : fmtDH.format(d).replace(",", ""); }
    default: return typeof v === "number" ? formatNumber(v, Number.isInteger(v) ? 0 : 2) : String(v);
  }
}

/** Matriz pronta (linhas[][] com cabeçalho na primeira linha) → mesmas regras. */
export function colunasDaMatriz(m: readonly (readonly unknown[])[]): { colunas: ColunaExport<readonly unknown[]>[]; linhas: readonly (readonly unknown[])[] } {
  const [cab = [], ...resto] = m;
  return { colunas: cab.map((t, i) => ({ titulo: String(t ?? ""), valor: (l: readonly unknown[]) => l[i] })), linhas: resto };
}

const seguro = (t: string) => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t);
function hash(s: string) { let h1 = 0x811c9dc5, h2 = 0; for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = (h2 * 31 + s.charCodeAt(i)) >>> 0; } return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(2).toUpperCase(); }

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportarDados<T>(o: OpcoesExport<T>): Promise<string> {
  const agora = new Date(); agora.setSeconds(0, 0);
  const cols = o.colunas.filter((c) => o.incluirOcultas || !c.oculta);
  const cel = (l: T, c: ColunaExport<T>) => formatarValor(c.valor ? c.valor(l) : (l as Record<string, unknown>)[c.chave ?? ""], c.tipo, c.casas);
  const cab = cols.map((c) => c.titulo);
  const corpo = o.linhas.map((l) => cols.map((c) => cel(l, c)));
  const titulo = o.titulo ?? o.assunto;
  const ctx = contextoCompleto({ titulo, modulo: o.modulo, periodo: o.periodo, filtros: o.filtros, geradoEm: agora }, cab);
  const nome = nomeArquivo({ modulo: ctx.modulo, assunto: o.assunto, periodo: ctx.periodo, data: agora });
  const contrato = { titulo, modulo: ctx.modulo, periodo: ctx.periodo, filtros: ctx.filtros, geradoEm: agora };
  const direita = (c: ColunaExport<T>) => c.alinhamento === "right" || (c.tipo != null && c.tipo !== "texto" && c.tipo !== "data" && c.tipo !== "datahora");

  if (o.formato === "csv") {
    const csv = [cab, ...corpo].map((l) => l.map((t) => `"${seguro(t).replace(/"/g, '""')}"`).join(";")).join("\n");
    baixar(new Blob(["\ufeff" + envolverCsv(csv, titulo, contrato)], { type: "text/csv;charset=utf-8" }), `${nome}.csv`);
  } else if (o.formato === "xlsx") {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = ctx.usuario ?? "Norauto Gestão"; wb.created = agora; wb.modified = agora; wb.lastPrinted = agora;
    const ws = wb.addWorksheet("Dados");
    ws.columns = cols.map((c, i) => ({ header: c.titulo, key: `c${i}`, width: Math.max(12, Math.min(40, c.titulo.length + 4)), style: { alignment: { horizontal: direita(c) ? "right" : "left" } } }));
    ws.getRow(1).font = { bold: true };
    corpo.forEach((l) => ws.addRow(l.map(seguro)));
    aplicarContratoExcel(wb, contrato, cab);
    const buf = await wb.xlsx.writeBuffer();
    baixar(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${nome}.xlsx`);
  } else {
    const { blob } = await gerarPdfDados(o);
    baixar(blob, `${nome}.pdf`);
  }
  return nome;
}

/** Gera o PDF padrão sem baixar (usado pela exportação e por prévias na tela). */
export async function gerarPdfDados<T>(o: Omit<OpcoesExport<T>, "formato">): Promise<{ nome: string; blob: Blob }> {
  const agora = new Date(); agora.setSeconds(0, 0);
  const cols = o.colunas.filter((c) => o.incluirOcultas || !c.oculta);
  const cel = (l: T, c: ColunaExport<T>) => formatarValor(c.valor ? c.valor(l) : (l as Record<string, unknown>)[c.chave ?? ""], c.tipo, c.casas);
  const cab = cols.map((c) => c.titulo);
  const corpo = o.linhas.map((l) => cols.map((c) => cel(l, c)));
  const titulo = o.titulo ?? o.assunto;
  const ctx = contextoCompleto({ titulo, modulo: o.modulo, periodo: o.periodo, filtros: o.filtros, geradoEm: agora }, cab);
  const nome = nomeArquivo({ modulo: ctx.modulo, assunto: o.assunto, periodo: ctx.periodo, data: agora });
  const contrato = { titulo, modulo: ctx.modulo, periodo: ctx.periodo, filtros: ctx.filtros, geradoEm: agora };
  const direita = (c: ColunaExport<any>) => c.alinhamento === "right" || (c.tipo != null && c.tipo !== "texto" && c.tipo !== "data" && c.tipo !== "datahora");
    const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/lib/client-logo")]);
    const f = await logos.prepararFaixaLogos(o.cliente);
    const doc = new jsPDF({ orientation: cols.length > 6 ? "landscape" : "portrait", unit: "pt", format: "a4" });
    doc.setCreationDate(agora); doc.setFileId(hash(nome + JSON.stringify(corpo)));
    const y0 = logos.desenharFaixaLogos(doc as never, f, { top: 16, margin: 40 });
    doc.setFontSize(14); doc.text(titulo, 40, y0 + 10);
    doc.setFontSize(9); doc.setTextColor(120); doc.text(`${o.linhas.length.toLocaleString("pt-BR")} registro(s)`, 40, y0 + 26);
    autoTable(doc, {
      startY: y0 + 38, margin: { top: 80, left: 40, right: 40 },
      didDrawPage: (d: { pageNumber: number }) => { if (d.pageNumber > 1) logos.desenharFaixaLogos(doc as never, f, { top: 16, margin: 40 }); },
      head: [cab], body: corpo, styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      columnStyles: Object.fromEntries(cols.map((c, i) => [i, { halign: direita(c) ? "right" : "left" }])),
    });
    for (const sec of o.secoes ?? []) {
      let y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y0) + 22;
      if (y > doc.internal.pageSize.getHeight() - 90) { doc.addPage(); y = logos.desenharFaixaLogos(doc as never, f, { top: 16, margin: 40 }) + 14; }
      doc.setFontSize(11); doc.setTextColor(30); doc.text(sec.titulo, 40, y);
      autoTable(doc, {
        startY: y + 8, margin: { top: 80, left: 40, right: 40 },
        didDrawPage: (d: { pageNumber: number }) => { if (d.pageNumber > 1) logos.desenharFaixaLogos(doc as never, f, { top: 16, margin: 40 }); },
        head: [sec.colunas.map((c) => c.titulo)],
        body: sec.linhas.length ? sec.linhas.map((l) => sec.colunas.map((c) => formatarValor(c.valor ? c.valor(l) : l[c.chave ?? ""], c.tipo, c.casas))) : [[{ content: "Nenhuma nota.", colSpan: sec.colunas.length }]],
        styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: [71, 85, 105], textColor: 255 },
        columnStyles: Object.fromEntries(sec.colunas.map((c, i) => [i, { halign: direita(c) ? "right" : "left" }])),
      });
    }
    aplicarContratoPdf(doc, contrato, cab);
    return { nome, blob: doc.output("blob") };
}
