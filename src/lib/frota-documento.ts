// Gera o PDF formal "Anexo — Especificação técnica da frota e vida útil de peças"
// a partir do conteúdo guardado (snapshot). Norauto à esquerda, cliente à direita.
import type { ConteudoDocumento } from "./vida-util";

const NAVY: [number, number, number] = [37, 38, 122];
const YELLOW: [number, number, number] = [255, 212, 0];
const M = 40;

const fmtData = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const dataExtenso = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

export async function gerarPdfFrota(c: ConteudoDocumento): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    import("./client-logo"),
  ]);
  const faixa = await logos.prepararFaixaLogos({ contractId: c.contrato.id, cnpj: c.contrato.cnpj, nome: c.contrato.cliente });
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 84;
  const BOTTOM = H - 50;
  let y = TOP;

  const novaPagina = () => { doc.addPage(); y = TOP; };
  const garantir = (h: number) => { if (y + h > BOTTOM) novaPagina(); };
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const titulo = (t: string) => {
    garantir(40);
    doc.setFillColor(...NAVY);
    doc.rect(M, y, W - 2 * M, 22, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(255);
    doc.text(t.toUpperCase(), M + 8, y + 15);
    doc.setTextColor(20);
    y += 34;
  };
  const paragrafo = (t: string, o: { size?: number; bold?: boolean; indent?: number; gap?: number } = {}) => {
    doc.setFont("helvetica", o.bold ? "bold" : "normal");
    doc.setFontSize(o.size ?? 10);
    const linhas = doc.splitTextToSize(t, W - 2 * M - (o.indent ?? 0));
    for (const l of linhas) {
      garantir(14);
      doc.text(l, M + (o.indent ?? 0), y);
      y += (o.size ?? 10) * 1.4;
    }
    y += o.gap ?? 4;
  };
  const tabela = (head: string[], body: (string | number)[][], opts: Record<string, unknown> = {}) => {
    autoTable(doc, {
      head: [head],
      body,
      startY: y,
      margin: { top: TOP, left: M, right: M, bottom: H - BOTTOM },
      styles: { fontSize: 8.5, cellPadding: 4, valign: "middle", overflow: "linebreak", textColor: 30 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [245, 246, 251] },
      ...opts,
    });
    y = lastY() + 14;
  };

  // ── Capa / identificação
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text("ANEXO — ESPECIFICAÇÃO TÉCNICA DA FROTA", W / 2, y, { align: "center" });
  y += 18;
  doc.text("E VIDA ÚTIL DE PEÇAS", W / 2, y, { align: "center" });
  y += 14;
  doc.setDrawColor(...YELLOW);
  doc.setLineWidth(2);
  doc.line(W / 2 - 60, y, W / 2 + 60, y);
  doc.setLineWidth(0.5);
  y += 18;
  doc.setTextColor(20);

  tabela(["Identificação", ""], [
    ["Documento", `${c.numero}${c.minuta ? "  (MINUTA)" : ""}`],
    ["Contrato", c.contrato.numero],
    ["Contratante", c.contrato.cliente],
    ["CNPJ da contratante", c.contrato.cnpj ?? "—"],
    ["Contratada", c.empresaNorauto],
    ["Objeto", c.contrato.objeto ?? "—"],
    ["Vigência", `${fmtData(c.contrato.inicio)} a ${fmtData(c.contrato.fim)}${c.contrato.meses ? ` (${c.contrato.meses} meses)` : ""}`],
    ["Emissão", `${fmtData(c.emitidoEm)} · versão ${String(c.versao).padStart(2, "0")}`],
  ], { showHead: false, columnStyles: { 0: { cellWidth: 140, fontStyle: "bold", textColor: NAVY } } });

  // ── 1. Objetivo
  titulo("1. Objetivo");
  paragrafo(
    `Este anexo estabelece a especificação técnica dos veículos disponibilizados pela CONTRATADA à CONTRATANTE no âmbito do contrato ${c.contrato.numero} e define, para cada modelo, os prazos de vida útil de referência das peças sujeitas a desgaste, servindo de padrão para o planejamento da manutenção preventiva, a substituição de componentes e o acompanhamento da frota durante a vigência contratual.`,
  );

  // ── 2. Composição da frota
  titulo("2. Composição da frota");
  const totalVeic = c.itens.reduce((s, i) => s + i.quantidade, 0);
  tabela(
    ["Item", "Descrição", "Modelo ofertado", "Condição", "Qtd.", "Rodagem est."],
    [
      ...c.itens.map((i) => [
        i.item, i.descricao, i.modelo.nome, i.condicao === "usado" ? "Usado" : "Zero km", i.quantidade,
        i.kmMes ? `${i.kmMes.toLocaleString("pt-BR")} km/mês` : "—",
      ]),
      ["", "Total de veículos", "", "", totalVeic, ""],
    ],
    {
      columnStyles: { 0: { cellWidth: 32, halign: "center" }, 3: { cellWidth: 52 }, 4: { cellWidth: 36, halign: "center" }, 5: { cellWidth: 70 } },
      didParseCell: (d: { row: { index: number }; section: string; cell: { styles: Record<string, unknown> } }) => {
        if (d.section === "body" && d.row.index === c.itens.length) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [255, 246, 191]; }
      },
    },
  );

  // ── 3. Especificação técnica
  titulo("3. Especificação técnica por item");
  for (const i of c.itens) {
    garantir(70);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text(`3.${i.item}  ${i.descricao.toUpperCase()}`, M, y);
    y += 14;
    doc.setTextColor(20);
    paragrafo(`Modelo: ${i.modelo.nome} (${i.condicao === "usado" ? "veículo usado" : "zero km"}) · Quantidade: ${String(i.quantidade).padStart(2, "0")} · Categoria: ${i.modelo.categoria}`, { size: 9.5, gap: 2 });
    const linhas: string[][] = [];
    const n = Math.max(i.requisitos.length, i.modelo.ficha.length + i.modelo.especificacoes.length);
    const fab = [...i.modelo.ficha, ...i.modelo.especificacoes];
    for (let k = 0; k < n; k++) linhas.push([i.requisitos[k] ? `• ${i.requisitos[k]}` : "", fab[k] ? `• ${fab[k]}` : ""]);
    if (linhas.length) {
      tabela(["Requisitos mínimos do contrato", "Ficha técnica do modelo ofertado"], linhas, {
        styles: { fontSize: 8.5, cellPadding: 3, overflow: "linebreak", textColor: 30 },
        alternateRowStyles: {},
        columnStyles: { 0: { cellWidth: (W - 2 * M) / 2 }, 1: { cellWidth: (W - 2 * M) / 2 } },
      });
    }
  }

  // ── 4. Vida útil das peças
  titulo("4. Vida útil de referência das peças por modelo");
  paragrafo(
    "Prazo de substituição preventiva por desgaste natural, valendo o que ocorrer primeiro entre a quilometragem e o prazo em meses. A previsão de troca considera a rodagem mensal estimada para o item; as trocas previstas referem-se a cada veículo durante a vigência do contrato.",
    { size: 9 },
  );
  for (const t of c.tabelas) {
    garantir(80);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text(`${t.nome.toUpperCase()}`, M, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(110);
    doc.text(`${t.kmMes ? `Rodagem estimada: ${t.kmMes.toLocaleString("pt-BR")} km/mês` : "Rodagem não informada — previsão apenas por tempo"}${t.aprovado ? "" : " · tabela em revisão"}`, W - M, y, { align: "right" });
    doc.setTextColor(20);
    y += 8;
    let ultimo = "";
    tabela(
      ["Sistema", "Peça / componente", "Vida útil de referência", "Previsão de troca", "Trocas na vigência"],
      t.pecas.map((p) => {
        const s = p.sistema === ultimo ? "" : p.sistema;
        ultimo = p.sistema;
        return [s, p.peca, p.vida, p.previsao, p.trocas];
      }),
      { columnStyles: { 0: { cellWidth: 72, fontStyle: "bold", textColor: NAVY }, 2: { cellWidth: 110 }, 3: { cellWidth: 100 }, 4: { cellWidth: 62, halign: "center" } } },
    );
  }

  // ── 5. Condições gerais
  titulo("5. Condições gerais");
  c.condicoes.forEach((t, k) => paragrafo(`5.${k + 1}  ${t}`, { size: 9.5 }));

  // ── 6. Assinaturas
  garantir(170);
  titulo("6. Aceite");
  paragrafo(`${c.local}, ${dataExtenso(c.emitidoEm)}.`, { gap: 40 });
  const colW = (W - 2 * M - 40) / 2;
  const assinatura = (x: number, linhas: string[]) => {
    doc.setDrawColor(60);
    doc.line(x, y, x + colW, y);
    doc.setFontSize(9);
    linhas.forEach((l, k) => {
      doc.setFont("helvetica", k === 0 ? "bold" : "normal");
      doc.text(l, x + colW / 2, y + 13 + k * 12, { align: "center" });
    });
  };
  assinatura(M, [c.empresaNorauto, c.signatario.nome || "Representante legal", c.signatario.cargo || "CONTRATADA"]);
  assinatura(M + colW + 40, [c.contrato.cliente, "Representante legal", "CONTRATANTE"]);
  y += 60;

  // ── Cabeçalho, rodapé e marca d'água em todas as páginas
  const total = doc.getNumberOfPages();
  for (let pg = 1; pg <= total; pg++) {
    doc.setPage(pg);
    logos.desenharFaixaLogos(doc as never, faixa, { top: 16, margin: M });
    doc.setDrawColor(220);
    doc.line(M, H - 38, W - M, H - 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(120);
    doc.text(`${c.numero} · Contrato ${c.contrato.numero} · ${c.contrato.cliente}`, M, H - 26);
    doc.text(`Página ${pg} de ${total}`, W - M, H - 26, { align: "right" });
    if (c.minuta) {
      const d = doc as unknown as { GState: new (o: { opacity: number }) => unknown; setGState: (g: unknown) => void };
      d.setGState(new d.GState({ opacity: 0.12 }));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(90);
      doc.setTextColor(200, 30, 30);
      doc.text("MINUTA", W / 2, H / 2, { align: "center", angle: 35 });
      d.setGState(new d.GState({ opacity: 1 }));
    }
    doc.setTextColor(20);
  }
  return doc.output("blob");
}

export async function baixarPdfFrota(c: ConteudoDocumento) {
  const blob = await gerarPdfFrota(c);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${c.numero}${c.minuta ? "-MINUTA" : ""}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
