// Relatório final da auditoria do cliente: dados da auditoria, nota recebida × nota atualizada, checklist completo
// (atendido / não atendido / não se aplica), plano de ação com prazos e responsáveis, tratativas com histórico e todas
// as evidências (fotos dentro do relatório; PDFs anexados ao final). Norauto à esquerda, cliente à direita. Roda no navegador.
import { METODO_NOTA_LABEL, RESULTADO_LABEL, type MetodoNota, type NotaAuditoria, type RespostaAud, type ResultadoAud } from "./sgg-requisitos";
import { RESPOSTA_LABEL, andamentoPlano, contarResultados } from "./sgg-auditoria";
import { PRIORIDADE_LABEL, type Prioridade } from "./sgg-plano";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 36;
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const fdh = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const fn = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const STATUS: Record<string, string> = { aberta: "Aberta", em_andamento: "Em andamento", concluida: "Concluída" };
const COR_RES: Record<RespostaAud, [number, number, number]> = { conforme: [22, 128, 61], parcial: [180, 110, 0], nao_conforme: [185, 28, 28], na: [100, 100, 110] };

export type EvidenciaPdf = { nome: string; descricao: string | null; mime: string | null; criada: string; dados: ArrayBuffer | null };
export type AcaoPdf = {
  id: string; resposta_id: string | null; descricao: string; responsavel: string | null; prazo: string | null; prioridade: string | null;
  status: string; concluida_em: string | null; tratativa: string | null;
  evidencias: EvidenciaPdf[]; historico: { texto: string; created_at: string }[];
};
export type RelatorioAuditoria = {
  auditoria: {
    titulo: string | null; data: string; auditor: string | null; tipo: string; cliente: string | null; contrato: string | null; cnpj: string | null; contract_id: string;
    nota_recebida: number | null; nota_recebida_texto: string | null; resultado_texto: string | null; arquivo_nome: string | null;
  };
  respostas: { id: string; categoria: string; pergunta: string; resultado: RespostaAud | null; peso: number; obrigatorio: boolean; referencia: string | null; evidencia: string | null }[];
  acoes: AcaoPdf[];
  notaOriginal: NotaAuditoria;
  notaAtual: NotaAuditoria & { corrigidos: number };
  hoje: string;
  metodo?: MetodoNota;
};

async function paraJpeg(buf: ArrayBuffer, mime: string): Promise<{ url: string; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(new Blob([buf], { type: mime }));
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return { url: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height };
  } catch { return null; }
}

export async function gerarRelatorioAuditoriaPdf(r: RelatorioAuditoria): Promise<{ blob: Blob; falhas: string[] }> {
  const [{ default: jsPDF }, { default: autoTable }, logos, { anexarPdfs }] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo"), import("./pdf-anexos")]);
  const faixa = await logos.prepararFaixaLogos({ contractId: r.auditoria.contract_id, cnpj: r.auditoria.cnpj, nome: r.auditoria.cliente });
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 64;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const topo = () => logos.desenharFaixaLogos(doc, faixa, { margin: M, top: 14, altura: 30 });
  const novaPagina = () => { doc.addPage(); topo(); return TOP; };
  const garantir = (y: number, alt: number) => (y + alt > H - 40 ? novaPagina() : y);
  const secao = (y: number, t: string, alt = 40) => {
    y = garantir(y, alt);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY);
    doc.text(t, M, y); doc.setDrawColor(...NAVY); doc.setLineWidth(0.6); doc.line(M, y + 4, W - M, y + 4);
    doc.setTextColor(30);
    return y + 16;
  };
  const and = andamentoPlano(r.acoes, r.hoje);
  const k = contarResultados(r.respostas);
  const final = and.completo || r.acoes.length === 0;
  const ordemResp = new Map(r.respostas.map((x, i) => [x.id, i + 1]));
  const acaoDaResp = new Map(r.acoes.filter((a) => a.resposta_id).map((a) => [a.resposta_id as string, a]));
  const numAcao = new Map(r.acoes.map((a, i) => [a.id, i + 1]));

  topo();
  let y = TOP;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY);
  doc.text(final ? "RELATÓRIO FINAL DE AUDITORIA E TRATATIVAS" : "RELATÓRIO PARCIAL DE AUDITORIA E TRATATIVAS", W / 2, y, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90);
  doc.text(final ? "Todas as ações do plano foram concluídas com tratativa e evidência." : `${and.abertas} ação(ões) ainda em aberto — a nota atualizada considera só as concluídas.`, W / 2, y + 12, { align: "center" });
  y += 24;

  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 3 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 78, fillColor: [240, 241, 248] }, 2: { fontStyle: "bold", cellWidth: 70, fillColor: [240, 241, 248] } },
    body: [
      ["Cliente", r.auditoria.cliente ?? "—", "Contrato", r.auditoria.contrato ?? "—"],
      ["Auditoria", r.auditoria.titulo ?? "—", "Data", fd(r.auditoria.data)],
      ["Auditor", r.auditoria.auditor ?? "—", "Tipo", r.auditoria.tipo === "cliente" ? "Auditoria do cliente" : "Interna"],
      ["Relatório original", r.auditoria.arquivo_nome ?? "—", "Emitido em", fdh(new Date().toISOString())],
    ],
  });
  y = lastY() + 14;

  // Caixas de nota
  const caixas: { t: string; v: string; s: string; cor: [number, number, number] }[] = [
    { t: "Nota recebida", v: fn(r.auditoria.nota_recebida), s: r.auditoria.resultado_texto ?? r.auditoria.nota_recebida_texto ?? "informada no relatório", cor: [90, 90, 100] },
    { t: "Nota na auditoria (sistema)", v: fn(r.notaOriginal.nota), s: r.notaOriginal.resultado ? RESULTADO_LABEL[r.notaOriginal.resultado as ResultadoAud] : "—", cor: [185, 28, 28] },
    { t: "Nota atualizada", v: fn(r.notaAtual.nota), s: `${r.notaAtual.resultado ? RESULTADO_LABEL[r.notaAtual.resultado as ResultadoAud] : "—"} · ${r.notaAtual.corrigidos} item(ns) corrigido(s)`, cor: [22, 128, 61] },
  ];
  const bw = (W - 2 * M - 16) / 3;
  caixas.forEach((c, i) => {
    const x = M + i * (bw + 8);
    doc.setDrawColor(...c.cor); doc.setLineWidth(1); doc.roundedRect(x, y, bw, 58, 4, 4);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(80); doc.text(c.t, x + 8, y + 13);
    doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...c.cor); doc.text(c.v, x + 8, y + 36);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(80); doc.text(doc.splitTextToSize(c.s, bw - 16).slice(0, 2), x + 8, y + 48);
  });
  y += 70;
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100);
  const porSecao = r.metodo === "secoes";
  const regra = doc.splitTextToSize(`Cálculo: ${METODO_NOTA_LABEL[r.metodo ?? "itens"].toLowerCase()}. Atendido vale 100%, Regular 70% e Não atendido 0; não se aplica fica fora da conta.${porSecao ? ` Nota = média das seções (${r.notaOriginal.secoes.filter((x) => x.nota != null).map((x) => `${x.categoria} ${fn(x.nota)}`).join(" · ")}).` : ""} Na nota atualizada, item não atendido ou regular cuja ação foi concluída com tratativa e evidência conta como atendido. Item obrigatório não atendido reprova.`, W - 2 * M);
  doc.text(regra, M, y); y += regra.length * 9 + 6;

  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 8.5, cellPadding: 3, halign: "center" },
    headStyles: { fillColor: NAVY, textColor: 255 },
    head: [["Itens", "Atendidos", "Regular", "Não atendidos", "Não se aplica", "Ações", "Concluídas", "Em aberto", "Atrasadas"]],
    body: [[k.total, k.atendidos, k.regulares, k.naoAtendidos, k.naoAplica, and.total, and.concluidas, and.abertas, and.atrasadas].map(String)],
  });
  y = lastY() + 18;

  // 1. Checklist completo
  y = secao(y, "1. Checklist completo");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid", styles: { fontSize: 7.5, cellPadding: 2.5, valign: "middle" },
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7.5 },
    columnStyles: { 0: { cellWidth: 22, halign: "center" }, 1: { cellWidth: 70 }, 3: { cellWidth: 62, halign: "center", fontStyle: "bold" }, 4: { cellWidth: 82 } },
    head: [["Nº", "Grupo", "Item avaliado", "Resultado", "Situação atual"]],
    body: r.respostas.map((x, i) => {
      const a = acaoDaResp.get(x.id);
      const atual = x.resultado !== "nao_conforme" && !(x.resultado === "parcial" && a) ? "—" : a?.status === "concluida" ? `Corrigido em ${fd(a.concluida_em)} (ação ${numAcao.get(a.id)})` : a ? `Em tratativa (ação ${numAcao.get(a.id)})` : "Sem ação";
      const det = [x.pergunta, [x.referencia, x.obrigatorio ? "obrigatório" : null, x.evidencia].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
      return [String(i + 1), x.categoria, det, x.resultado ? RESPOSTA_LABEL[x.resultado] : "—", atual];
    }),
    didParseCell: (d) => {
      if (d.section !== "body") return;
      const res = r.respostas[d.row.index]?.resultado;
      if (d.column.index === 3 && res) d.cell.styles.textColor = COR_RES[res];
      if (d.column.index === 4 && (res === "nao_conforme" || (res === "parcial" && acaoDaResp.has(r.respostas[d.row.index].id)))) d.cell.styles.textColor = acaoDaResp.get(r.respostas[d.row.index].id)?.status === "concluida" ? COR_RES.conforme : COR_RES.nao_conforme;
    },
    didDrawPage: () => { topo(); },
  });
  y = lastY() + 18;

  // 2. Plano de ação
  y = secao(y, "2. Plano de ação");
  if (!r.acoes.length) { doc.setFontSize(9); doc.text("Nenhuma ação aberta.", M, y); y += 16; }
  else {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid", styles: { fontSize: 7.5, cellPadding: 2.5 },
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7.5 },
      columnStyles: { 0: { cellWidth: 24, halign: "center" }, 2: { cellWidth: 40 }, 3: { cellWidth: 78 }, 4: { cellWidth: 50 }, 5: { cellWidth: 62 }, 6: { cellWidth: 40, halign: "center" } },
      head: [["Ação", "O que fazer", "Prior.", "Responsável", "Prazo", "Situação", "Evid."]],
      body: r.acoes.map((a, i) => [
        `${i + 1}${a.resposta_id && ordemResp.has(a.resposta_id) ? `\n(item ${ordemResp.get(a.resposta_id)})` : ""}`, a.descricao,
        a.prioridade ? PRIORIDADE_LABEL[a.prioridade as Prioridade] ?? a.prioridade : "—", a.responsavel ?? "—", fd(a.prazo),
        a.status === "concluida" ? `Concluída\n${fd(a.concluida_em)}` : `${STATUS[a.status] ?? a.status}${a.prazo && a.prazo < r.hoje ? "\n(atrasada)" : ""}`,
        String(a.evidencias.length),
      ]),
      didParseCell: (d) => {
        if (d.section === "body" && d.column.index === 5) d.cell.styles.textColor = r.acoes[d.row.index].status === "concluida" ? COR_RES.conforme : COR_RES.nao_conforme;
      },
      didDrawPage: () => { topo(); },
    });
    y = lastY() + 18;
  }

  // 3. Tratativas e evidências
  const anexos: { nome: string; dados: ArrayBuffer }[] = [];
  const descricoes: Record<string, string> = {};
  const falhas: string[] = [];
  if (r.acoes.length) {
    y = secao(y, "3. Tratativas e evidências", 120);
    for (const [i, a] of r.acoes.entries()) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9);
      const tit = doc.splitTextToSize(`Ação ${i + 1}${a.resposta_id && ordemResp.has(a.resposta_id) ? ` · item ${ordemResp.get(a.resposta_id)}` : ""} — ${a.descricao}`, W - 2 * M - 8).slice(0, 4);
      y = garantir(y, 60 + tit.length * 11);
      doc.setFillColor(240, 241, 248); doc.rect(M, y - 10, W - 2 * M, 6 + tit.length * 11, "F");
      doc.setTextColor(...NAVY);
      doc.text(tit, M + 4, y + 1);
      y += 6 + tit.length * 11;
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60);
      doc.text(`Responsável: ${a.responsavel ?? "—"}   ·   Prazo: ${fd(a.prazo)}   ·   Situação: ${STATUS[a.status] ?? a.status}${a.concluida_em ? ` em ${fd(a.concluida_em)}` : ""}`, M, y); y += 12;
      doc.setFont("helvetica", "bold"); doc.setTextColor(30); doc.text("Tratativa:", M, y);
      doc.setFont("helvetica", "normal");
      const tl = doc.splitTextToSize(a.tratativa?.trim() || "Não registrada.", W - 2 * M - 50);
      doc.text(tl, M + 48, y); y += tl.length * 10 + 4;
      if (a.historico.length) {
        autoTable(doc, {
          startY: y, margin: { left: M, right: M, top: TOP }, theme: "plain", styles: { fontSize: 7, cellPadding: 1.5, textColor: 70 },
          columnStyles: { 0: { cellWidth: 70 } },
          body: [...a.historico].reverse().map((h) => [fdh(h.created_at), h.texto.replace(/→/g, "»")]),
          didDrawPage: () => { topo(); },
        });
        y = lastY() + 6;
      }
      // Fotos: duas por linha
      const imgs = a.evidencias.filter((e) => (e.mime ?? "").startsWith("image/") && e.dados);
      const colW = (W - 2 * M - 12) / 2;
      for (let j = 0; j < imgs.length; j += 2) {
        const par = await Promise.all(imgs.slice(j, j + 2).map((e) => paraJpeg(e.dados!, e.mime!)));
        const alts = par.map((p) => (p ? Math.min(200, (colW * p.h) / p.w) : 20));
        const alt = Math.max(...alts) + 14;
        y = garantir(y, alt);
        par.forEach((p, n) => {
          const e = imgs[j + n];
          const x = M + n * (colW + 12);
          if (!p) { falhas.push(e.nome); doc.setFontSize(7.5); doc.text(`Imagem não pôde ser lida: ${e.nome}`, x, y + 10); return; }
          const h = alts[n]; const w = (p.w * h) / p.h;
          doc.addImage(p.url, "JPEG", x + (colW - w) / 2, y, w, h);
          doc.setFontSize(7); doc.setTextColor(80);
          doc.text(doc.splitTextToSize(`${e.nome}${e.descricao ? ` — ${e.descricao}` : ""} · ${fdh(e.criada)}`, colW)[0], x, y + h + 9);
        });
        y += alt + 4;
      }
      const outros = a.evidencias.filter((e) => !((e.mime ?? "").startsWith("image/") && e.dados));
      for (const e of outros) {
        y = garantir(y, 12);
        const pdf = (e.mime === "application/pdf" || e.nome.toLowerCase().endsWith(".pdf")) && e.dados;
        const chave = `Ação ${i + 1} — ${e.nome}`;
        if (pdf) { anexos.push({ nome: chave, dados: e.dados! }); descricoes[chave] = e.descricao ?? ""; }
        doc.setFontSize(7.5); doc.setTextColor(60);
        doc.text(`• ${e.nome}${e.descricao ? ` — ${e.descricao}` : ""} (${fdh(e.criada)})${pdf ? " — anexado ao final deste relatório" : e.dados ? " — arquivo guardado no sistema" : " — não foi possível baixar"}`, M + 4, y);
        if (!e.dados) falhas.push(e.nome);
        y += 11;
      }
      if (!a.evidencias.length) { doc.setFontSize(7.5); doc.setTextColor(185, 28, 28); doc.text("Sem evidências anexadas.", M + 4, y); y += 11; }
      y += 10;
    }
  }

  // Encerramento
  y = garantir(y, 60);
  y = secao(y, final ? "4. Conclusão" : "4. Situação atual");
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(30);
  const concl = final
    ? `Todas as ${and.total} ações foram concluídas com registro de tratativa e evidência. A nota passou de ${fn(r.notaOriginal.nota)} para ${fn(r.notaAtual.nota)} (${r.notaAtual.resultado ? RESULTADO_LABEL[r.notaAtual.resultado as ResultadoAud] : "—"}).`
    : `${and.concluidas} de ${and.total} ações concluídas; ${and.atrasadas} atrasada(s). Nota atual ${fn(r.notaAtual.nota)}; ao concluir as ações restantes, a nota é recalculada.`;
  const cl = doc.splitTextToSize(concl, W - 2 * M); doc.text(cl, M, y); y += cl.length * 11;

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`${r.auditoria.cliente ?? ""} · auditoria de ${fd(r.auditoria.data)}`, M, H - 18);
    doc.text(`Página ${p} de ${total}${anexos.length ? " + anexos" : ""}`, W - M, H - 18, { align: "right" });
  }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Relatório de auditoria SGG" });
  const blob = doc.output("blob");
  if (!anexos.length) return { blob, falhas };
  const out = await anexarPdfs(blob, anexos, { titulo: "Anexos — evidências em PDF", subtitulo: `${anexos.length} documento(s) enviados como evidência das ações.`, descricoes });
  return { blob: out.blob, falhas: [...falhas, ...out.falhas] };
}
