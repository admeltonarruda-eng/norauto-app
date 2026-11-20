// PDF e Excel das O.S. por contrato (gerados no navegador), com a logo da Norauto e a do cliente de cada contrato.
import { diasEmAberto, type GrupoContrato } from "./os-por-contrato";

export type LinhaOs = {
  id: string; numero: number; status: string; tipo: string; aberta_em: string; contract_id?: string | null; veiculo_id: string;
  placa: string; tag?: string | null; modelo: string | null; servico: string; prioridade: string | null; statusLabel: string; tipoLabel: string;
  km: number | null; agendada: string | null; fornecedor: string | null; telefone: string | null;
};
export type DadosOsContrato = { titulo: string; subtitulo: string; grupos: GrupoContrato<LinhaOs>[] };

const NAVY: [number, number, number] = [37, 38, 122];
const AMARELO: [number, number, number] = [255, 243, 196];
const dBr = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const km = (v: number | null) => (v == null ? "—" : `${v.toLocaleString("pt-BR")} km`);
const nomeGrupo = (g: GrupoContrato<LinhaOs>) => (g.numero ? `${g.nome} · Contrato ${g.numero}` : g.nome);
const cab = ["O.S.", "Placa", "TAG cliente", "Modelo", "Tipo", "Planos / serviço", "Status", "Km", "Abertura", "Agendada", "Dias", "Fornecedor"];
const linha = (o: LinhaOs, hoje: Date) => [String(o.numero), o.placa, o.tag || "—", o.modelo ?? "—", o.prioridade && o.tipo === "corretiva" ? `${o.tipoLabel} (${o.prioridade})` : o.tipoLabel,
  o.servico || "—", o.statusLabel, km(o.km), dBr(o.aberta_em), dBr(o.agendada), String(diasEmAberto(o.aberta_em, hoje)),
  [o.fornecedor, o.telefone].filter(Boolean).join(" · ") || "—"];

export async function gerarPdfOsPorContrato(d: DadosOsContrato): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixas = await Promise.all(d.grupos.map((g) => logos.prepararFaixaLogos(g.contractId ? { contractId: g.contractId, cnpj: g.cnpj, nome: g.nome } : null)));
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const hoje = new Date();
  const total = d.grupos.reduce((s, g) => s + g.ordens.length, 0);
  let atual = 0;
  const topo = () => {
    const g = d.grupos[atual];
    logos.desenharFaixaLogos(doc, faixas[atual], { top: 14, margin: 28, altura: 30 });
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
    doc.text(d.titulo, W / 2, 28, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60);
    doc.text(g ? nomeGrupo(g) : d.subtitulo, W / 2, 41, { align: "center", maxWidth: W - 360 });
  };
  const rodape = () => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Norauto Gestão · ${d.subtitulo} · ${total} O.S. · gerado em ${hoje.toLocaleString("pt-BR")} · página ${doc.getNumberOfPages()}`, 28, H - 16);
  };
  if (!d.grupos.length) {
    logos.desenharFaixaLogos(doc, await logos.prepararFaixaLogos(null), { top: 14, margin: 28, altura: 30 });
    doc.setFontSize(11); doc.text("Nenhuma O.S. para os filtros escolhidos.", 28, 90); rodape();
    (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "O.S. por contrato" });
    return doc.output("blob");
  }
  d.grupos.forEach((g, i) => {
    atual = i;
    if (i > 0) doc.addPage();
    topo();
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(0);
    doc.text(nomeGrupo(g), 28, 66);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(60);
    doc.text(`${g.ordens.length} O.S. · ${g.preventivas} preventiva(s) · ${g.corretivas} corretiva(s) · mais antiga há ${g.maisAntigaDias} dia(s)`, 28, 78);
    autoTable(doc, {
      startY: 86, margin: { left: 28, right: 28, top: 58, bottom: 28 },
      head: [cab], body: g.ordens.map((o) => linha(o, hoje)),
      styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: NAVY, fontSize: 7.5 },
      columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 52 }, 2: { cellWidth: 50 }, 5: { cellWidth: 160 }, 7: { halign: "right" }, 10: { halign: "right", cellWidth: 30 } },
      didParseCell: (c) => { if (c.section === "body") { const o = g.ordens[c.row.index]; if (o && diasEmAberto(o.aberta_em, hoje) > 15) c.cell.styles.fillColor = AMARELO; } },
      didDrawPage: () => { topo(); rodape(); },
    });
  });
  // Resumo final com todos os contratos.
  atual = -1;
  doc.addPage();
  logos.desenharFaixaLogos(doc, await logos.prepararFaixaLogos(null), { top: 14, margin: 28, altura: 30 });
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
  doc.text(`${d.titulo} · Resumo`, W / 2, 28, { align: "center" });
  autoTable(doc, {
    startY: 66, margin: { left: 28, right: 28 },
    head: [["Cliente / contrato", "O.S.", "Preventivas", "Corretivas", "Mais antiga (dias)"]],
    body: [...d.grupos.map((g) => [nomeGrupo(g), g.ordens.length, g.preventivas, g.corretivas, g.maisAntigaDias]),
      ["Total", total, d.grupos.reduce((s, g) => s + g.preventivas, 0), d.grupos.reduce((s, g) => s + g.corretivas, 0), Math.max(...d.grupos.map((g) => g.maisAntigaDias))]],
    styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
    didParseCell: (c) => { if (c.section === "body" && c.row.index === d.grupos.length) c.cell.styles.fontStyle = "bold"; },
  });
  rodape();
  doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
  doc.text("Linhas em amarelo: O.S. aberta há mais de 15 dias.", 28, H - 28);
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "O.S. por contrato" });
  return doc.output("blob");
}

const nomeAba = (s: string, usados: Set<string>) => {
  const base = s.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Contrato";
  let n = base; let i = 2;
  while (usados.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  usados.add(n.toLowerCase());
  return n;
};

export async function gerarExcelOsPorContrato(d: DadosOsContrato): Promise<Blob> {
  const [ExcelJS, logos] = await Promise.all([import("exceljs"), import("./client-logo")]);
  const wb = new ExcelJS.Workbook();
  const hoje = new Date();
  const norauto = await logos.carregarImagem(logos.NORAUTO_LOGO_URL);
  const idNorauto = norauto ? wb.addImage({ base64: norauto.dataUrl, extension: "png" }) : null;
  const logoEm = (ws: import("exceljs").Worksheet, id: number, img: { w: number; h: number }, col: number) => {
    const s = logos.encaixarLogo(img.w, img.h, 150, 44);
    ws.addImage(id, { tl: { col, row: 0.15 }, ext: { width: s.w, height: s.h } });
  };
  const usados = new Set<string>();
  const cabecalho = (ws: import("exceljs").Worksheet, cols: number, titulo: string, sub: string) => {
    ws.getRow(1).height = 40; ws.getRow(2).height = 18;
    if (idNorauto != null && norauto) logoEm(ws, idNorauto, norauto, 0);
    ws.mergeCells(1, 3, 1, cols - 2);
    const t = ws.getCell(1, 3); t.value = titulo; t.font = { bold: true, size: 13, color: { argb: "FF25267A" } }; t.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(2, 1, 2, cols);
    const s = ws.getCell(2, 1); s.value = sub; s.font = { size: 10 }; s.alignment = { horizontal: "center" };
  };
  const cabTabela = (ws: import("exceljs").Worksheet, row: number, titulos: string[]) => {
    const r = ws.getRow(row);
    titulos.forEach((c, i) => { const cell = r.getCell(i + 1); cell.value = c; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
  };

  // Resumo
  const rs = wb.addWorksheet(nomeAba("Resumo", usados));
  cabecalho(rs, 5, d.titulo, d.subtitulo);
  cabTabela(rs, 4, ["Cliente / contrato", "O.S.", "Preventivas", "Corretivas", "Mais antiga (dias)"]);
  [44, 10, 13, 13, 18].forEach((w, i) => (rs.getColumn(i + 1).width = w));
  d.grupos.forEach((g, i) => { rs.getRow(5 + i).values = [nomeGrupo(g), g.ordens.length, g.preventivas, g.corretivas, g.maisAntigaDias]; });
  const tr = rs.getRow(5 + d.grupos.length);
  tr.values = ["Total", d.grupos.reduce((s, g) => s + g.ordens.length, 0), d.grupos.reduce((s, g) => s + g.preventivas, 0), d.grupos.reduce((s, g) => s + g.corretivas, 0),
    d.grupos.length ? Math.max(...d.grupos.map((g) => g.maisAntigaDias)) : 0];
  tr.font = { bold: true };

  // Uma aba por contrato, com a logo do cliente à direita.
  const larg = [8, 11, 14, 24, 16, 44, 14, 11, 12, 12, 7, 34];
  for (const g of d.grupos) {
    const ws = wb.addWorksheet(nomeAba(g.nome, usados), { views: [{ state: "frozen", ySplit: 5 }] });
    cabecalho(ws, cab.length, d.titulo, `${nomeGrupo(g)} · ${g.ordens.length} O.S. · ${g.preventivas} preventiva(s) · ${g.corretivas} corretiva(s)`);
    if (g.contractId) {
      const f = await logos.prepararFaixaLogos({ contractId: g.contractId, cnpj: g.cnpj, nome: g.nome });
      if (f.cliente) logoEm(ws, wb.addImage({ base64: f.cliente.dataUrl, extension: "png" }), f.cliente, cab.length - 1);
    }
    ws.getCell(3, 1).value = d.subtitulo; ws.getCell(3, 1).font = { italic: true, size: 9, color: { argb: "FF666666" } };
    larg.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    cabTabela(ws, 5, [...cab.slice(0, 11), "Fornecedor / telefone"]);
    g.ordens.forEach((o, i) => {
      const r = ws.getRow(6 + i);
      const dias = diasEmAberto(o.aberta_em, hoje);
      r.values = [o.numero, o.placa, o.tag ?? "", o.modelo ?? "", o.prioridade && o.tipo === "corretiva" ? `${o.tipoLabel} (${o.prioridade})` : o.tipoLabel, o.servico, o.statusLabel,
        o.km, dBr(o.aberta_em), o.agendada ? dBr(o.agendada) : "", dias, [o.fornecedor, o.telefone].filter(Boolean).join(" · ")];
      r.getCell(8).numFmt = "#,##0";
      if (dias > 15) for (let c = 1; c <= cab.length; c++) r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3C4" } };
    });
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + g.ordens.length, column: cab.length } };
  }
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "O.S. por contrato" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
