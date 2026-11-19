// Ficha de controle de entrega de EPI / uniformes (modelo NR-6) em PDF: dados do colaborador, termo de responsabilidade,
// entregas (data, item, CA, quantidade, tamanho, motivo, troca prevista, devolução) e as assinaturas digitais do colaborador.
// Norauto à esquerda, cliente do contrato do colaborador à direita.
import { MOTIVO_LABEL, situacaoTroca, termoResponsabilidade, type Categoria, type Motivo } from "./epi";
import { codigoAssinatura } from "./os-assinatura";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 32;
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const fdh = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export type FichaPdf = {
  categoria: Categoria | "todos";
  colaborador: { nome: string; cpf: string | null; matricula: string | null; funcao: string | null; admissao: string | null; empresa: string | null; contract_id: string | null; tomador: string | null };
  filial: string | null;
  entregas: { id: string; categoria: Categoria; entregue_em: string; item_nome: string; ca_numero: string | null; quantidade: number; tamanho: string; motivo: string; troca_prevista: string | null; devolvido_em: string | null; devolucao_motivo: string | null; origem?: string | null; ficha_importada_id?: string | null; responsavel_entrega?: string | null; anulada_em?: string | null; anulada_motivo?: string | null }[];
  assinaturas: { id: string; entregas: string[]; assinado_nome: string | null; assinado_em: string | null; conteudo_hash: string | null; assinatura_png: string | null }[];
  /** Fichas antigas (papel) já transcritas: listadas na ficha nova e, quando houver o arquivo, anexadas no fim como original. */
  fichasAnteriores?: { id: string; arquivo_nome: string; data_ficha: string | null; itens_importados: number; created_at: string }[];
  /** Texto da nota quando a ficha faz parte do dossiê único (originais e outras fichas no mesmo PDF). */
  notaDossie?: string;
  anexos?: { ficha_id: string; nome: string; tipo: "pdf" | "jpg" | "png"; bytes: Uint8Array }[];
};

const titulo = (c: FichaPdf["categoria"]) =>
  c === "epi" ? "FICHA DE CONTROLE DE ENTREGA DE EPI" : c === "uniforme" ? "FICHA DE CONTROLE DE ENTREGA DE UNIFORMES" : "FICHA DE CONTROLE DE ENTREGA DE EPI E UNIFORMES";

export async function gerarFichaPdf(f: FichaPdf): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(f.colaborador.contract_id ? { contractId: f.colaborador.contract_id } : { nome: f.colaborador.tomador });
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 70;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const cabecalho = () => { logos.desenharFaixaLogos(doc, faixa, { margin: M, top: 14, altura: 30 }); };
  cabecalho();
  let y = TOP;

  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY);
  doc.text(titulo(f.categoria), W / 2, y, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90);
  doc.text("Conforme NR-6 (Equipamento de Proteção Individual) e art. 158 da CLT", W / 2, y + 12, { align: "center" });
  y += 24;

  const cpf = String(f.colaborador.cpf ?? "").replace(/\D/g, "");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 3 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 70, fillColor: [240, 241, 248] }, 2: { fontStyle: "bold", cellWidth: 70, fillColor: [240, 241, 248] } },
    body: [
      ["Empresa", f.colaborador.empresa ?? "Norauto", "Filial", f.filial ?? "—"],
      ["Colaborador", f.colaborador.nome, "CPF", cpf.length === 11 ? cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : (f.colaborador.cpf ?? "—")],
      ["Função", f.colaborador.funcao ?? "—", "Matrícula", f.colaborador.matricula ?? "—"],
      ["Admissão", fd(f.colaborador.admissao), "Cliente / tomador", f.colaborador.tomador ?? "—"],
    ],
  });
  y = lastY() + 18;

  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY);
  doc.text("TERMO DE RESPONSABILIDADE", M, y); y += 11;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(30);
  for (const p of termoResponsabilidade(f.colaborador.empresa)) {
    const linhas = doc.splitTextToSize(p, W - 2 * M);
    doc.text(linhas, M, y); y += linhas.length * 10 + 3;
  }
  y += 4;

  // Assinatura de cada entrega = ficha assinada que a cobre (código curto do hash).
  const assinadas = f.assinaturas.filter((a) => a.assinado_em);
  const idx = new Map<string, number>();
  assinadas.forEach((a, i) => { for (const e of a.entregas) if (!idx.has(e)) idx.set(e, i + 1); });
  const entregas = [...f.entregas].filter((e) => f.categoria === "todos" || e.categoria === f.categoria).sort((a, b) => a.entregue_em.localeCompare(b.entregue_em));
  // Entregas vindas de ficha antiga: assinadas no papel; a coluna aponta o nº da ficha anterior anexada.
  const anteriores = [...(f.fichasAnteriores ?? [])].sort((a, b) => (a.data_ficha ?? a.created_at).localeCompare(b.data_ficha ?? b.created_at));
  const nPapel = new Map(anteriores.map((a, i) => [a.id, i + 1]));
  const papel = (e: FichaPdf["entregas"][number]) => e.origem === "ficha_papel";
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7.5, halign: "center" },
    styles: { fontSize: 7.5, cellPadding: 2.5, valign: "middle" },
    columnStyles: { 0: { cellWidth: 44, halign: "center" }, 2: { cellWidth: 36, halign: "center" }, 3: { cellWidth: 22, halign: "center" }, 4: { cellWidth: 26, halign: "center" }, 5: { cellWidth: 48 }, 6: { cellWidth: 60 }, 7: { cellWidth: 46, halign: "center" }, 8: { cellWidth: 50, halign: "center" }, 9: { cellWidth: 58, halign: "center" } },
    head: [["Entrega", "Item", "CA", "Qtd", "Tam.", "Motivo", "Responsável", "Troca prevista", "Devolução", "Assinatura"]],
    body: entregas.length ? entregas.map((e) => {
      const n = idx.get(e.id);
      return [fd(e.entregue_em), e.item_nome, e.categoria === "epi" ? (e.ca_numero ?? "sem CA") : "—", String(e.quantidade), e.tamanho || "—",
        MOTIVO_LABEL[e.motivo as Motivo] ?? e.motivo, e.responsavel_entrega ?? "—", e.anulada_em ? "—" : fd(e.troca_prevista),
        e.anulada_em ? `ANULADA ${fd(e.anulada_em)}${e.anulada_motivo ? `\n${e.anulada_motivo}` : ""}` : e.devolvido_em ? `${fd(e.devolvido_em)}${e.devolucao_motivo ? `\n${e.devolucao_motivo}` : ""}` : "—",
        papel(e) ? `Ficha em papel${e.ficha_importada_id && nPapel.get(e.ficha_importada_id) ? ` nº ${nPapel.get(e.ficha_importada_id)}` : ""}`
          : n ? `Digital nº ${n}\n${fd(assinadas[n - 1].assinado_em)}` : "PENDENTE"];
    }) : [[{ content: "Nenhuma entrega registrada.", colSpan: 10, styles: { halign: "center", textColor: 120 } }]],
    didParseCell: (d) => {
      if (d.section === "body" && d.column.index === 9 && d.cell.raw === "PENDENTE") { d.cell.styles.textColor = [200, 30, 30]; d.cell.styles.fontStyle = "bold"; }
      if (d.section === "body" && d.column.index === 7) {
        const e = entregas[d.row.index];
        if (!e || e.anulada_em || e.devolvido_em || !e.troca_prevista) return;
        const st = situacaoTroca(e.troca_prevista, new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10));
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.textColor = st === "vencida" ? [200, 30, 30] : st === "proxima" ? [190, 130, 0] : [20, 130, 60];
      }
    },
    didDrawPage: () => cabecalho(),
  });
  y = lastY() + 14;

  if (assinadas.length) {
    if (y + 30 > H - 60) { doc.addPage(); cabecalho(); y = TOP; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY);
    doc.text("ASSINATURAS DIGITAIS DO COLABORADOR", M, y); y += 8;
    const larg = (W - 2 * M - 20) / 3;
    let col = 0;
    for (const [i, a] of assinadas.entries()) {
      if (col === 0 && y + 92 > H - 50) { doc.addPage(); cabecalho(); y = TOP; }
      const x = M + col * (larg + 10);
      doc.setDrawColor(200); doc.roundedRect(x, y, larg, 86, 3, 3);
      if (a.assinatura_png) {
        try {
          const p = doc.getImageProperties(a.assinatura_png);
          const esc = Math.min((larg - 16) / p.width, 40 / p.height);
          doc.addImage(a.assinatura_png, "PNG", x + (larg - p.width * esc) / 2, y + 4 + (40 - p.height * esc) / 2, p.width * esc, p.height * esc);
        } catch { /* imagem inválida: fica só o texto */ }
      }
      doc.setDrawColor(120); doc.line(x + 8, y + 48, x + larg - 8, y + 48);
      doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(20);
      doc.text(`Nº ${i + 1} — ${a.assinado_nome ?? ""}`, x + larg / 2, y + 58, { align: "center", maxWidth: larg - 8 });
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(80);
      doc.text(`${fdh(a.assinado_em)} · ${a.entregas.length} item(ns)`, x + larg / 2, y + 68, { align: "center" });
      doc.text(`Código ${codigoAssinatura(a.conteudo_hash)}`, x + larg / 2, y + 78, { align: "center" });
      col = (col + 1) % 3;
      if (col === 0) y += 94;
    }
    if (col !== 0) y += 94;
  }
  if (anteriores.length) {
    if (y + 40 > H - 60) { doc.addPage(); cabecalho(); y = TOP; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY);
    doc.text("HISTÓRICO TRANSCRITO DE FICHAS ANTERIORES (ASSINADAS NO PAPEL)", M, y); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: [240, 241, 248], textColor: 30, fontSize: 7.5 }, styles: { fontSize: 7.5, cellPadding: 2.5 },
      columnStyles: { 0: { cellWidth: 40, halign: "center" }, 2: { cellWidth: 70, halign: "center" }, 3: { cellWidth: 60, halign: "center" }, 4: { cellWidth: 80, halign: "center" } },
      head: [["Ficha", "Arquivo original", "Data da ficha", "Entregas", "Anexada em"]],
      body: anteriores.map((a, i) => [`nº ${i + 1}`, a.arquivo_nome, fd(a.data_ficha), String(a.itens_importados), fd(a.created_at)]),
      didDrawPage: () => cabecalho(),
    });
    y = lastY() + 6;
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(90);
    const nota = doc.splitTextToSize(f.notaDossie ? f.notaDossie : f.anexos?.length
      ? "As fichas originais seguem anexadas ao final deste documento, na mesma ordem, como evidência das assinaturas no papel."
      : "As fichas originais ficam guardadas no sistema como evidência das assinaturas no papel.", W - 2 * M);
    doc.text(nota, M, y + 6); y += nota.length * 9 + 10;
  }
  const pend = entregas.filter((e) => !idx.has(e.id) && !papel(e) && !e.anulada_em).length;
  if (pend) {
    if (y + 20 > H - 50) { doc.addPage(); cabecalho(); y = TOP; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(200, 30, 30);
    doc.text(`${pend} entrega(s) ainda sem assinatura do colaborador.`, M, y + 6);
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`${titulo(f.categoria)} · ${f.colaborador.nome} · emitida em ${fdh(new Date().toISOString())}`, M, H - 20);
    doc.text(`Página ${p} de ${total}`, W - M, H - 20, { align: "right" });
  }
  const anexos = [...(f.anexos ?? [])].sort((a, b) => (nPapel.get(a.ficha_id) ?? 99) - (nPapel.get(b.ficha_id) ?? 99));
  if (!anexos.length) return doc.output("blob");
  return anexarOriginais(doc.output("arraybuffer"), anexos, nPapel);
}

/** Junta ao final da ficha nova as fichas antigas originais (PDF página a página; foto em página A4), com a identificação no rodapé. */
async function anexarOriginais(ficha: ArrayBuffer, anexos: NonNullable<FichaPdf["anexos"]>, nPapel: Map<string, number>): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const out = await PDFDocument.load(ficha);
  const fonte = await out.embedFont(StandardFonts.Helvetica);
  const rodape = (pg: import("pdf-lib").PDFPage, texto: string) => {
    const t = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "");
    pg.drawRectangle({ x: 0, y: 0, width: pg.getWidth(), height: 18, color: rgb(1, 1, 1) });
    pg.drawText(t, { x: 20, y: 6, size: 7, font: fonte, color: rgb(0.35, 0.35, 0.35) });
  };
  for (const a of anexos) {
    const rot = `Anexo - ficha anterior n ${nPapel.get(a.ficha_id) ?? "?"} (original): ${a.nome}`;
    try {
      if (a.tipo === "pdf") {
        const src = await PDFDocument.load(a.bytes, { ignoreEncryption: true });
        const pags = await out.copyPages(src, src.getPageIndices());
        pags.forEach((p, i) => { out.addPage(p); rodape(p, `${rot} - pag. ${i + 1}/${pags.length}`); });
      } else {
        const img = a.tipo === "png" ? await out.embedPng(a.bytes) : await out.embedJpg(a.bytes);
        const pg = out.addPage([595.28, 841.89]);
        const esc = Math.min((595.28 - 40) / img.width, (841.89 - 60) / img.height);
        pg.drawImage(img, { x: (595.28 - img.width * esc) / 2, y: 30 + (841.89 - 60 - img.height * esc) / 2, width: img.width * esc, height: img.height * esc });
        rodape(pg, rot);
      }
    } catch {
      const pg = out.addPage([595.28, 841.89]);
      pg.drawText(`${rot}: arquivo original nao pode ser incorporado; consulte-o no sistema.`.normalize("NFD").replace(/[^\x20-\x7e]/g, ""), { x: 30, y: 800, size: 9, font: fonte });
    }
  }
  const bytes = await out.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
