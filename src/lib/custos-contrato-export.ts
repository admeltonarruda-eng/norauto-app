// PDF e Excel dos custos de manutenção por contrato (gerados no navegador), com a logo da Norauto e a do cliente.
import type { GrupoCusto, LinhaCusto, Totais } from "./custos-contrato";

export type LinhaRel = LinhaCusto & { placa: string; tag: string | null; modelo: string | null };
export type DadosCustos = {
  titulo: string; subtitulo: string; totais: Totais;
  porMes: ({ mes: string } & Totais)[];
  grupos: (Omit<GrupoCusto, "linhas"> & { linhas: LinhaRel[] })[];
};

const NAVY: [number, number, number] = [37, 38, 122];
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBr = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`);
const tipoLabel = (t: string) => (t === "corretiva" ? "Corretiva" : t === "lavagem" ? "Lavagem" : "Preventiva");
export const nomeGrupoCusto = (g: { nome: string; numero: string | null }) => (g.numero ? `${g.nome} · Contrato ${g.numero}` : g.nome);
const valores = (t: Totais) => [brl(t.pecas), brl(t.maoObra), brl(t.frete), t.desconto ? `- ${brl(t.desconto)}` : "-", brl(t.total)];

export async function gerarPdfCustos(d: DadosCustos): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixaGeral = await logos.prepararFaixaLogos(d.grupos.length === 1 && d.grupos[0].contractId ? { contractId: d.grupos[0].contractId, cnpj: d.grupos[0].cnpj, nome: d.grupos[0].nome } : null);
  const faixas = await Promise.all(d.grupos.map((g) => logos.prepararFaixaLogos(g.contractId ? { contractId: g.contractId, cnpj: g.cnpj, nome: g.nome } : null)));
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const hoje = new Date();
  let faixa = faixaGeral, sub = d.subtitulo;
  const topo = () => {
    logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: 28, altura: 30 });
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
    doc.text(d.titulo, W / 2, 28, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60);
    doc.text(sub, W / 2, 41, { align: "center", maxWidth: W - 360 });
  };
  const rodape = () => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Norauto Gestão · ${d.subtitulo} · custos das ordens de compra emitidas (O.S. canceladas não contam) · gerado em ${hoje.toLocaleString("pt-BR")} · página ${doc.getNumberOfPages()}`, 28, H - 16);
  };
  const cabCustos = ["Peças", "Mão de obra", "Frete", "Desconto", "Total"];
  const dir = (de: number, ate: number) => Object.fromEntries(Array.from({ length: ate - de + 1 }, (_, i) => [de + i, { halign: "right" as const }]));
  // Cabeçalho alinhado como a coluna (colunas de valores à direita).
  const alinharCab = (de: number) => (c: { section: string; column: { index: number }; cell: { styles: { halign?: string } } }) => { if (c.section === "head" && c.column.index >= de) c.cell.styles.halign = "right"; };

  // Página 1: resumo por contrato e por mês.
  topo();
  autoTable(doc, {
    startY: 62, margin: { left: 28, right: 28, top: 58, bottom: 28 },
    head: [["Cliente / contrato", "O.S.", ...cabCustos, "% do total"]],
    body: [...d.grupos.map((g) => [nomeGrupoCusto(g), g.os, ...valores(g), pct(g.participacao)]), ["Total geral", d.totais.os, ...valores(d.totais), d.totais.total ? "100,0%" : "—"]],
    styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY }, columnStyles: dir(1, 7),
    didParseCell: (c) => { alinharCab(1)(c); if (c.section === "body" && c.row.index === d.grupos.length) c.cell.styles.fontStyle = "bold"; },
    didDrawPage: () => { topo(); rodape(); },
  });
  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  autoTable(doc, {
    startY: y, margin: { left: 28, right: 28, top: 58, bottom: 28 },
    head: [["Mês", "O.S.", ...cabCustos]],
    body: d.porMes.map((m) => [rotuloMes(m.mes), m.os, ...valores(m)]),
    styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY }, columnStyles: dir(1, 6), didParseCell: alinharCab(1),
    didDrawPage: () => { topo(); rodape(); },
  });

  // Uma seção por contrato com a logo do cliente.
  d.grupos.forEach((g, i) => {
    faixa = faixas[i]; sub = nomeGrupoCusto(g);
    doc.addPage(); topo();
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(0);
    doc.text(nomeGrupoCusto(g), 28, 66);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(60);
    doc.text(`${g.os} O.S. · peças ${brl(g.pecas)} · mão de obra ${brl(g.maoObra)} · frete ${brl(g.frete)} · desconto ${brl(g.desconto)} · total ${brl(g.total)}`, 28, 78);
    autoTable(doc, {
      startY: 86, margin: { left: 28, right: 28, top: 58, bottom: 28 },
      head: [["O.S.", "Data OC", "Placa", "TAG cliente", "Tipo", "Fornecedor", ...cabCustos]],
      body: [...g.linhas.map((l) => [String(l.numero), dBr(l.data), l.placa, l.tag || "—", tipoLabel(l.tipo), l.fornecedor || "—", ...valores(l as unknown as Totais)]),
        ["", "", "", "", "", "Total do contrato", ...valores(g)]],
      styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: NAVY, fontSize: 7.5 }, columnStyles: { 5: { cellWidth: 170 }, ...dir(6, 10) },
      didParseCell: (c) => { alinharCab(6)(c); if (c.section === "body" && c.row.index === g.linhas.length) c.cell.styles.fontStyle = "bold"; },
      didDrawPage: () => { topo(); rodape(); },
    });
  });
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Custos de manutenção por contrato" });
  return doc.output("blob");
}

const nomeAba = (s: string, usados: Set<string>) => {
  const base = s.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Contrato";
  let n = base; let i = 2;
  while (usados.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  usados.add(n.toLowerCase());
  return n;
};

export async function gerarExcelCustos(d: DadosCustos): Promise<Blob> {
  const [ExcelJS, logos] = await Promise.all([import("exceljs"), import("./client-logo")]);
  const wb = new ExcelJS.Workbook();
  const norauto = await logos.carregarImagem(logos.NORAUTO_LOGO_URL);
  const idNorauto = norauto ? wb.addImage({ base64: norauto.dataUrl, extension: "png" }) : null;
  type WS = import("exceljs").Worksheet;
  const logoEm = (ws: WS, id: number, img: { w: number; h: number }, col: number) => {
    const s = logos.encaixarLogo(img.w, img.h, 150, 44);
    ws.addImage(id, { tl: { col, row: 0.15 }, ext: { width: s.w, height: s.h } });
  };
  const usados = new Set<string>();
  const cabecalho = (ws: WS, cols: number, sub: string) => {
    ws.getRow(1).height = 40; ws.getRow(2).height = 18;
    if (idNorauto != null && norauto) logoEm(ws, idNorauto, norauto, 0);
    ws.mergeCells(1, 3, 1, cols - 2);
    const t = ws.getCell(1, 3); t.value = d.titulo; t.font = { bold: true, size: 13, color: { argb: "FF25267A" } }; t.alignment = { horizontal: "center", vertical: "middle" };
    ws.mergeCells(2, 1, 2, cols);
    const s = ws.getCell(2, 1); s.value = sub; s.font = { size: 10 }; s.alignment = { horizontal: "center" };
  };
  const cabTabela = (ws: WS, row: number, titulos: string[]) => {
    const r = ws.getRow(row);
    titulos.forEach((c, i) => { const cell = r.getCell(i + 1); cell.value = c; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
  };
  const moeda = (ws: WS, cols: number[]) => cols.forEach((c) => (ws.getColumn(c).numFmt = '"R$" #,##0.00'));
  const v = (t: Totais) => [t.pecas, t.maoObra, t.frete, t.desconto, t.total];

  const rs = wb.addWorksheet(nomeAba("Resumo por contrato", usados));
  cabecalho(rs, 8, d.subtitulo);
  cabTabela(rs, 4, ["Cliente / contrato", "O.S.", "Peças", "Mão de obra", "Frete", "Desconto", "Total", "% do total"]);
  [44, 8, 16, 16, 14, 14, 16, 11].forEach((w, i) => (rs.getColumn(i + 1).width = w));
  d.grupos.forEach((g, i) => { rs.getRow(5 + i).values = [nomeGrupoCusto(g), g.os, ...v(g), g.participacao ?? 0]; rs.getRow(5 + i).getCell(8).numFmt = "0.0%"; });
  const tr = rs.getRow(5 + d.grupos.length); tr.values = ["Total geral", d.totais.os, ...v(d.totais), d.totais.total ? 1 : 0]; tr.font = { bold: true }; tr.getCell(8).numFmt = "0.0%";
  moeda(rs, [3, 4, 5, 6, 7]);

  const ms = wb.addWorksheet(nomeAba("Por mês", usados));
  cabecalho(ms, 7, d.subtitulo);
  cabTabela(ms, 4, ["Mês", "O.S.", "Peças", "Mão de obra", "Frete", "Desconto", "Total"]);
  [12, 8, 16, 16, 14, 14, 16].forEach((w, i) => (ms.getColumn(i + 1).width = w));
  d.porMes.forEach((m, i) => { ms.getRow(5 + i).values = [rotuloMes(m.mes), m.os, ...v(m)]; });
  moeda(ms, [3, 4, 5, 6, 7]);

  const cab = ["O.S.", "Data OC", "Placa", "TAG cliente", "Modelo", "Tipo", "Fornecedor", "Peças", "Mão de obra", "Frete", "Desconto", "Total"];
  for (const g of d.grupos) {
    const ws = wb.addWorksheet(nomeAba(g.nome, usados), { views: [{ state: "frozen", ySplit: 5 }] });
    cabecalho(ws, cab.length, `${nomeGrupoCusto(g)} · ${d.subtitulo}`);
    if (g.contractId) {
      const f = await logos.prepararFaixaLogos({ contractId: g.contractId, cnpj: g.cnpj, nome: g.nome });
      if (f.cliente) logoEm(ws, wb.addImage({ base64: f.cliente.dataUrl, extension: "png" }), f.cliente, cab.length - 1);
    }
    [8, 11, 11, 14, 22, 12, 34, 15, 15, 13, 13, 15].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    cabTabela(ws, 5, cab);
    g.linhas.forEach((l, i) => { ws.getRow(6 + i).values = [l.numero, dBr(l.data), l.placa, l.tag ?? "", l.modelo ?? "", tipoLabel(l.tipo), l.fornecedor ?? "", l.pecas, l.maoObra, l.frete, l.desconto, l.total]; });
    const t = ws.getRow(6 + g.linhas.length); t.values = ["", "", "", "", "", "", "Total do contrato", ...v(g)]; t.font = { bold: true };
    moeda(ws, [8, 9, 10, 11, 12]);
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + g.linhas.length, column: cab.length } };
  }
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Custos de manutenção por contrato" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
