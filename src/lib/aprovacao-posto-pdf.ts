import { nomeRh } from "@/lib/nome-rh";
// PDF do relatório de conferência e aprovação de pagamento do posto. Norauto à esquerda, posto à direita.
// Gerado do conteúdo assinado (snapshot) — ou da prévia, marcada como "não assinado".
import { STATUS_LABEL, ORIGEM_LABEL, type Analise } from "./aprovacao-posto";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 36;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

export type ConteudoAprovacao = {
  fatura: { id: string; arquivo: string; posto: string | null; cnpj: string | null; nota_fiscal: string | null; periodo_inicio: string | null; periodo_fim: string | null };
  analise: Analise;
  decisao?: { rotulo: string; valor_aprovado: number; justificativa: string | null };
  assinante?: { nome: string; cargo: string; email: string };
  assinado_em?: string; codigo?: string;
};

export async function gerarPdfAprovacao(c: ConteudoAprovacao, extra: { hash?: string; assinatura?: string | null } = {}): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos({ cnpj: c.fatura.cnpj, nome: c.fatura.posto });
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 78;
  let y = TOP;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const garantir = (h: number) => { if (y + h > H - 50) { doc.addPage(); y = TOP; } };
  const titulo = (t: string) => {
    garantir(36);
    doc.setFillColor(...NAVY); doc.rect(M, y, W - 2 * M, 20, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(255); doc.text(t.toUpperCase(), M + 8, y + 14);
    doc.setTextColor(20); y += 28;
  };
  const t = c.analise.totais;

  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text("Relatório de conferência e aprovação de pagamento — posto de combustível", M, y); y += 18;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`Posto: ${c.fatura.posto ?? "—"}  ·  CNPJ: ${c.fatura.cnpj ?? "—"}  ·  NF: ${c.fatura.nota_fiscal ?? "—"}  ·  Período: ${fd(c.fatura.periodo_inicio)} a ${fd(c.fatura.periodo_fim)}  ·  Arquivo: ${c.fatura.arquivo}`, M, y); y += 14;
  doc.text("Fontes comparadas: fatura/extrato do posto × planilha do SharePoint (sincronização) × lançamentos dos motoristas (QR).", M, y); y += 14;
  if (!c.assinante) { doc.setTextColor(200, 0, 0); doc.setFont("helvetica", "bold"); doc.text("PRÉVIA — NÃO ASSINADO", M, y); doc.setTextColor(20); y += 14; }

  titulo("Resumo");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY },
    head: [["Total da fatura", "Soma das linhas", "Conferido", "Divergente", "Sem lançamento interno", "Fora da frota", "Repetido/incompleto", "A contestar", "Sugerido para pagar"]],
    body: [[brl(t.fatura), brl(t.somaLinhas), brl(t.conferido), brl(t.divergente), brl(t.soFatura), brl(t.foraFrota), brl(t.repetida), brl(t.contestar), brl(t.sugeridoAprovar)]],
  });
  y = lastY() + 8;
  doc.setFontSize(8.5);
  doc.text(`${t.qtd} linha(s) · ${t.qtdConfere} conferem · ${t.qtdComPlanilha} com planilha · ${t.qtdComMotorista} com lançamento do motorista · ${t.qtdInterno} lançamento(s) interno(s) não faturado(s) · ${t.litros.toLocaleString("pt-BR")} L de combustível`, M, y + 8);
  y += 18;
  for (const g of c.analise.inconsistenciasGerais) { garantir(12); doc.text(`• ${g.motivo}`, M, y); y += 11; }

  titulo("Preço por produto");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
    head: [["Produto", "Litros", "Valor", "Preço médio/L", "Referência/L"]],
    body: c.analise.porProduto.map((p) => [p.produto, p.litros.toLocaleString("pt-BR"), brl(p.valor), p.preco ? `R$ ${p.preco.toFixed(3)}` : "—", p.referencia ? `R$ ${p.referencia.toFixed(3)}` : "—"]),
  });
  y = lastY() + 12;

  const problemas = c.analise.linhas.filter((l) => l.status !== "confere" || l.inconsistencias.length);
  titulo(`Inconsistências por abastecimento (${problemas.length})`);
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, styles: { fontSize: 7, cellPadding: 2 }, headStyles: { fillColor: NAVY },
    columnStyles: { 8: { cellWidth: 260 } },
    head: [["#", "Data", "Placa", "Produto", "Litros", "Valor", "Planilha", "Motorista", "Situação / motivo", "A contestar"]],
    body: problemas.map((l) => [l.linha, fd(l.data), l.placa, l.produto ?? "—", l.litros.toFixed(2), brl(l.valor),
      l.planilha ? `${l.planilha.litros.toFixed(2)} L` : "—", l.motorista ? `${l.motorista.litros.toFixed(2)} L` : "—",
      `${STATUS_LABEL[l.status]}${l.inconsistencias.length ? ": " + l.inconsistencias.map((i) => i.motivo).join(" ") : ""}`, l.contestar ? brl(l.contestar) : "—"]),
  });
  y = lastY() + 12;

  if (c.analise.soInterno.length) {
    titulo(`Lançado internamente e não faturado pelo posto (${c.analise.soInterno.length})`);
    autoTable(doc, {
      startY: y, margin: { left: M, right: M }, styles: { fontSize: 7.5 }, headStyles: { fillColor: NAVY },
      head: [["Data", "Placa", "Origem", "Litros", "Valor", "Motorista", "Posto informado"]],
      body: c.analise.soInterno.map((x) => [fd(x.data), x.placa ?? "—", ORIGEM_LABEL[x.origem] ?? x.origem, x.litros.toFixed(2), brl(x.valor_total), nomeRh(x.motorista), x.posto ?? "—"]),
    });
    y = lastY() + 12;
  }

  titulo("Decisão da aprovação (gerente geral / admin)");
  garantir(120);
  doc.setFontSize(9.5);
  if (c.decisao && c.assinante) {
    doc.setFont("helvetica", "bold");
    doc.text(`${c.decisao.rotulo} — valor aprovado para pagamento: ${brl(c.decisao.valor_aprovado)} (glosa ${brl(t.fatura - c.decisao.valor_aprovado)})`, M, y); y += 14;
    doc.setFont("helvetica", "normal");
    if (c.decisao.justificativa) { const ls = doc.splitTextToSize(`Justificativa: ${c.decisao.justificativa}`, W - 2 * M); doc.text(ls, M, y); y += ls.length * 11 + 4; }
    if (extra.assinatura) { try { doc.addImage(extra.assinatura, "PNG", M, y, 180, 60); } catch { /* imagem inválida */ } }
    y += 64;
    doc.line(M, y, M + 240, y); y += 12;
    doc.text(`${c.assinante.nome} — ${c.assinante.cargo} (${c.assinante.email})`, M, y); y += 12;
    doc.text(`Assinado eletronicamente em ${new Date(c.assinado_em!).toLocaleString("pt-BR")} · Código ${c.codigo}`, M, y); y += 12;
    if (extra.hash) { doc.setFontSize(7); doc.text(`SHA-256 do conteúdo: ${extra.hash}`, M, y); }
  } else {
    doc.text("Aguardando assinatura do gerente geral ou administrador.", M, y);
  }

  const total = doc.getNumberOfPages();
  for (let pg = 1; pg <= total; pg++) {
    doc.setPage(pg);
    logos.desenharFaixaLogos(doc as never, faixa, { top: 14, margin: M });
    doc.setDrawColor(220); doc.line(M, H - 30, W - M, H - 30);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Aprovação de pagamento · ${c.fatura.posto ?? ""} · ${fd(c.fatura.periodo_inicio)} a ${fd(c.fatura.periodo_fim)}${c.codigo ? ` · Código ${c.codigo}` : ""}`, M, H - 18);
    doc.text(`Página ${pg} de ${total}`, W - M, H - 18, { align: "right" });
    doc.setTextColor(20);
  }
  return doc.output("blob");
}
