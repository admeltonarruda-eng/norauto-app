// PDF do ranking por modelo e do histórico de abastecimentos de um veículo (dados já calculados por ranking-modelos).
import { evolucaoMensalMotorista } from "./ranking-modelos";
import { alertasVariacaoContratos, type LimitesVariacao, variacaoContratos } from "./ranking-modelos";
import type { PontoEvolucao, AlertaConsumo, GrupoContrato, ModeloRank, MotoristaRank } from "./ranking-modelos";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 32;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
/**
 * Logos embutidas no próprio PDF (data URL), para aparecerem em qualquer leitor, fora do app.
 * Se o carregamento pelo navegador falhar, baixa o PNG da Norauto e lê largura/altura do cabeçalho do arquivo.
 */
async function faixaEmbutida(logos: typeof import("./client-logo"), ref: import("./client-logo").ClienteRef | null = null) {
  const faixa = await logos.prepararFaixaLogos(ref).catch(() => ({ norauto: null, cliente: null, clienteNome: null }));
  if (faixa.norauto) return faixa;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "http://localhost:8080";
    const buf = new Uint8Array(await (await fetch(new URL(logos.NORAUTO_LOGO_URL, base))).arrayBuffer());
    const dv = new DataView(buf.buffer);
    if (dv.getUint32(0) !== 0x89504e47) return faixa; // não é PNG
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { ...faixa, norauto: { dataUrl: `data:image/png;base64,${btoa(bin)}`, w: dv.getUint32(16), h: dv.getUint32(20) } };
  } catch { return faixa; }
}
const fd = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

export type HistoricoPdf = { placa: string; modelo: string; mediaPlaca: number | null; mediaModelo: number | null; linhas: { data: string; combustivel: string | null; litros: number; valor_total: number; km: number | null; rodado: number | null; kml: number | null; posto: string | null }[] };

export async function gerarPdfMedias(o: { periodo: string; contractId?: string | null; ranking?: ModeloRank[]; alertas?: AlertaConsumo[]; historico?: HistoricoPdf }): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await faixaEmbutida(logos, o.contractId ? { contractId: o.contractId } : null);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  let y = 76;
  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text("Médias de consumo — abastecimento", M, y); y += 16;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`${o.periodo} · Emitido em ${new Date().toLocaleString("pt-BR")}`, M, y); y += 14;

  if (o.alertas?.length) {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: [180, 30, 30] },
      head: [["Alerta", "Placa", "Modelo", "km/l veículo", "km/l modelo", "Diferença"]],
      body: o.alertas.map((a) => [a.tipo === "abaixo" ? "Consumo muito alto" : "Consumo muito baixo", a.placa, a.modelo, n(a.kml, 2), n(a.kmlModelo, 2), `${a.pct > 0 ? "+" : ""}${n(a.pct, 1)}%`]),
      didParseCell: (d) => { if (d.section === "body" && d.column.index === 5) d.cell.styles.textColor = o.alertas![d.row.index]!.tipo === "abaixo" ? [190, 0, 0] : [180, 120, 0]; },
    });
    y = lastY() + 14;
  }
  if (o.ranking) {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["#", "Modelo", "Veículos", "km/l", "km/L Arla", "Volume (L)", "Média/mês (L)", "Meses", "Km rodado", "Gasto", "Abast."]],
      body: o.ranking.map((r, i) => [`${i + 1}º`, r.modelo, r.veiculos, n(r.kml, 2), n(r.kmlArla, 0), n(r.litros), n(r.litrosMes), r.meses, r.km ? n(r.km) : "—", brl(r.valor), r.abastecimentos]),
    });
    y = lastY() + 18;
  }
  if (o.historico) {
    const h = o.historico;
    if (o.ranking) { doc.addPage(); y = 76; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    doc.text(`Histórico do veículo ${h.placa} — ${h.modelo}`, M, y); y += 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(`Média do veículo: ${h.mediaPlaca == null ? "—" : n(h.mediaPlaca, 2) + " km/l"} · Média do modelo: ${h.mediaModelo == null ? "—" : n(h.mediaModelo, 2) + " km/l"} · ${h.linhas.length} abastecimento(s)`, M, y); y += 8;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["Data", "Produto", "Litros", "Valor", "Km", "Rodado", "km/l", "Posto"]],
      body: h.linhas.map((l) => [fd(l.data), l.combustivel ?? "—", n(Number(l.litros), 1), brl(Number(l.valor_total)), n(l.km), n(l.rodado), n(l.kml, 2), l.posto ?? "—"]),
    });
  }
  paginaLegenda(doc as unknown as DocG);
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); logos.desenharFaixaLogos(doc as never, faixa, { top: 14, margin: M });
    doc.setFontSize(8); doc.text(`Página ${p} de ${total}`, doc.internal.pageSize.getWidth() - M, doc.internal.pageSize.getHeight() - 16, { align: "right" });
  }
  return doc.output("blob");
}

/** Ranking por motorista em PDF: resumo visual (barras do índice) ou detalhado (todos os lançamentos de cada motorista). */
export async function gerarPdfMotoristas(o: { periodo: string; ranking: MotoristaRank[]; detalhado: boolean }): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await faixaEmbutida(logos);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const H = doc.internal.pageSize.getHeight();
  const r = o.ranking;
  const cor = (i: number | null): [number, number, number] => (i == null ? [170, 170, 170] : i >= 100 ? [30, 140, 70] : i >= 85 ? [210, 150, 0] : [190, 30, 30]);
  let y = 76;
  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text(`Ranking por motorista — ${o.detalhado ? "relatório detalhado" : "resumo"}`, M, y); y += 16;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`${o.periodo} · Emitido em ${new Date().toLocaleString("pt-BR")}`, M, y); y += 12;
  doc.text("Índice = consumo do motorista comparado à média dos modelos que dirigiu (100 = na média; verde 100 ou mais, amarelo 85–99, vermelho <85).", M, y); y += 10;
  const tot = { lt: r.reduce((s, x) => s + x.litros, 0), v: r.reduce((s, x) => s + x.valor, 0), a: r.reduce((s, x) => s + x.abastecimentos, 0) };
  autoTable(doc, { startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 9 }, headStyles: { fillColor: NAVY },
    head: [["Motoristas", "Abastecimentos", "Litros", "Gasto", "Acima da média", "Abaixo de 85"]],
    body: [[r.length, tot.a, n(tot.lt), brl(tot.v), r.filter((x) => (x.indice ?? 0) >= 100).length, r.filter((x) => x.indice != null && x.indice < 85).length]] });
  y = lastY() + 10;
  autoTable(doc, { startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
    head: [["#", "Motorista", "Veículos", "Abast.", "Litros", "Gasto", "Km rodado", "km/l", "Índice", ""]],
    columnStyles: { 9: { cellWidth: 150 } },
    body: r.map((x, i) => [`${i + 1}º`, x.motorista, x.veiculos, x.abastecimentos, n(x.litros), brl(x.valor), x.km ? n(x.km) : "—", n(x.kml, 2), n(x.indice, 0), ""]),
    didDrawCell: (d) => {
      if (d.section !== "body" || d.column.index !== 9) return;
      const x = r[d.row.index]!; if (x.indice == null) return;
      const w = Math.min(1, x.indice / 150) * (d.cell.width - 8);
      doc.setFillColor(...cor(x.indice)); doc.rect(d.cell.x + 4, d.cell.y + d.cell.height / 2 - 3, w, 6, "F");
    } });
  if (o.detalhado) {
    for (const x of r) {
      doc.addPage(); y = 76;
      doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...cor(x.indice));
      doc.text(`${x.motorista} — índice ${n(x.indice, 0)}`, M, y); doc.setTextColor(20); y += 14;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      doc.text(`${x.abastecimentos} abastecimento(s) · ${x.veiculos} veículo(s) · ${n(x.litros)} L · ${brl(x.valor)} · ${x.km ? n(x.km) : "—"} km · ${n(x.kml, 2)} km/l`, M, y); y += 8;
      const ev = evolucaoMensalMotorista(x);
      if (ev.length) {
        // Gráfico: barras = índice (cor pela faixa, linha tracejada em 100); linha azul = km/l (escala à direita)
        const W = doc.internal.pageSize.getWidth(); const gx = M + 30, gw = W - 2 * M - 70, gh = 110, gy = y + 14;
        const maxI = Math.max(150, ...ev.map((e) => e.indice ?? 0)); const kmls = ev.map((e) => e.kml).filter((k): k is number => k != null);
        const maxK = Math.max(1, ...kmls) * 1.15; const slot = gw / ev.length; const bw = Math.min(28, slot * 0.6);
        doc.setFontSize(8); doc.setTextColor(20); doc.text("Evolução mensal — barras: índice · linha: km/l", M, y + 8);
        doc.setDrawColor(200); doc.line(gx, gy + gh, gx + gw, gy + gh); doc.line(gx, gy, gx, gy + gh);
        const y100 = gy + gh - (100 / maxI) * gh; doc.setLineDashPattern([3, 3], 0); doc.setDrawColor(120); doc.line(gx, y100, gx + gw, y100); doc.setLineDashPattern([], 0);
        doc.setFontSize(6.5); doc.text("100", gx - 4, y100 + 2, { align: "right" }); doc.text(`${n(maxK, 1)} km/l`, gx + gw + 4, gy + 4);
        const pts: [number, number][] = [];
        ev.forEach((e, i) => {
          const cx = gx + slot * i + slot / 2;
          if (e.indice != null) { const h = (e.indice / maxI) * gh; doc.setFillColor(...cor(e.indice)); doc.rect(cx - bw / 2, gy + gh - h, bw, h, "F"); doc.setTextColor(255); doc.text(n(e.indice, 0), cx, gy + gh - h + 9, { align: "center" }); }
          doc.setTextColor(90); doc.text(e.mes.slice(5) + "/" + e.mes.slice(2, 4), cx, gy + gh + 9, { align: "center" });
          if (e.kml != null) { const py = gy + gh - (e.kml / maxK) * gh; pts.push([cx, py]); doc.setTextColor(37, 38, 122); doc.text(n(e.kml, 1), cx + 4, py - 4); }
        });
        doc.setDrawColor(37, 38, 122); doc.setLineWidth(1.2);
        pts.forEach((p, i) => { if (i) doc.line(pts[i - 1]![0], pts[i - 1]![1], p[0], p[1]); });
        doc.setFillColor(37, 38, 122); pts.forEach((p) => doc.circle(p[0], p[1], 2, "F"));
        doc.setLineWidth(0.5); doc.setTextColor(20); y = gy + gh + 18;
      }
      autoTable(doc, { startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 7.5 }, headStyles: { fillColor: [90, 90, 140] },
        head: [["Mês", "Abast.", "Litros", "km/l", "Índice", "Vs mês anterior"]],
        body: ev.map((e) => [e.mes.split("-").reverse().join("/"), e.abastecimentos, n(e.litros), n(e.kml, 2), n(e.indice, 0), e.variacao == null ? "—" : `${e.variacao >= 0 ? "+" : ""}${n(e.variacao, 0)}`]),
        didParseCell: (d) => { if (d.section === "body" && d.column.index === 5) { const v = ev[d.row.index]!.variacao; if (v != null) d.cell.styles.textColor = v >= 0 ? [30, 140, 70] : v >= -10 ? [180, 120, 0] : [190, 30, 30]; } } });
      y = lastY() + 8;
      autoTable(doc, { startY: y, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 7.5 }, headStyles: { fillColor: NAVY },
        head: [["Data", "Placa", "Modelo", "Produto", "Litros", "Valor", "Km", "Rodado", "km/l", "Posto"]],
        body: x.linhas.map((l) => [fd(l.data), l.placa, l.modelo, l.combustivel ?? "—", n(Number(l.litros), 1), brl(Number(l.valor_total)), n(l.km), n(l.rodado), n(l.kml, 2), l.posto ?? "—"]) });
    }
  }
  paginaLegenda(doc as unknown as DocG);
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); logos.desenharFaixaLogos(doc as never, faixa, { top: 14, margin: M });
    doc.setFontSize(8); doc.text(`Página ${p} de ${total}`, doc.internal.pageSize.getWidth() - M, H - 16, { align: "right" });
  }
  return doc.output("blob");
}

type DocG = InstanceType<typeof import("jspdf").default>;
const corIndice = (i: number | null): [number, number, number] => (i == null ? [170, 170, 170] : i >= 100 ? [30, 140, 70] : i >= 85 ? [210, 150, 0] : [190, 30, 30]);
const rotPeriodo = (p: string) => (p.length === 4 ? p : `${p.slice(5)}/${p.slice(2, 4)}`);

/** Gráfico de evolução: barras = índice (cor pela faixa, tracejado em 100), linha azul = km/l (escala à direita), rótulos sem sobrepor. */
function graficoEvolucao(doc: DocG, x0: number, y0: number, w: number, h: number, titulo: string, ev: PontoEvolucao[]) {
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20); doc.text(titulo, x0, y0);
  if (!ev.length) { doc.setFont("helvetica", "normal"); doc.text("Sem dados no período.", x0, y0 + 16); return; }
  const gx = x0 + 26, gw = w - 60, gy = y0 + 12, gh = h - 30;
  const maxI = Math.max(150, ...ev.map((e) => e.indice ?? 0)); const maxK = Math.max(1, ...ev.map((e) => e.kml ?? 0)) * 1.15;
  const slot = gw / ev.length, bw = Math.min(28, slot * 0.6);
  doc.setDrawColor(200); doc.setLineWidth(0.5); doc.line(gx, gy + gh, gx + gw, gy + gh); doc.line(gx, gy, gx, gy + gh);
  const y100 = gy + gh - (100 / maxI) * gh; doc.setLineDashPattern([3, 3], 0); doc.setDrawColor(120); doc.line(gx, y100, gx + gw, y100); doc.setLineDashPattern([], 0);
  doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(90); doc.text("100", gx - 4, y100 + 2, { align: "right" }); doc.text(`${n(maxK, 1)} km/l`, gx + gw + 4, gy + 4);
  const pts: [number, number][] = [];
  const fonte = ev.length > 18 ? 5.5 : 6.5;
  ev.forEach((e, i) => {
    const cx = gx + slot * i + slot / 2; doc.setFontSize(fonte);
    if (e.indice != null) { const bh = (e.indice / maxI) * gh; doc.setFillColor(...corIndice(e.indice)); doc.rect(cx - bw / 2, gy + gh - bh, bw, bh, "F"); if (bh > 12) { doc.setTextColor(255); doc.text(n(e.indice, 0), cx, gy + gh - bh + 8, { align: "center" }); } }
    doc.setTextColor(90); doc.text(rotPeriodo(e.periodo), cx, gy + gh + 9, { align: "center" });
    if (e.kml != null) { const py = gy + gh - (e.kml / maxK) * gh; pts.push([cx, py]); doc.setTextColor(37, 38, 122); doc.text(n(e.kml, 1), cx + 3, py - 4); }
  });
  doc.setDrawColor(37, 38, 122); doc.setLineWidth(1.2); pts.forEach((p, i) => { if (i) doc.line(pts[i - 1]![0], pts[i - 1]![1], p[0], p[1]); });
  doc.setFillColor(37, 38, 122); pts.forEach((p) => doc.circle(p[0], p[1], 2, "F")); doc.setLineWidth(0.5); doc.setTextColor(20);
}

/** Página final "Como ler este relatório": fórmula do índice, faixas de cores e critérios das médias. */
function paginaLegenda(doc: DocG) {
  doc.addPage();
  const W = doc.internal.pageSize.getWidth(); const larg = W - 2 * M; let y = 80;
  const h = (t: string) => { doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(20); doc.text(t, M, y); y += 15; };
  const p = (t: string) => { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(40); const l = doc.splitTextToSize(t, larg); doc.text(l, M, y); y += l.length * 11 + 4; };
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(20); doc.text("Como ler este relatório", M, y); y += 24;
  h("Fórmula do índice");
  p("km/l = km rodado ÷ litros. O km rodado de cada abastecimento é o km do hodômetro menos o km do abastecimento anterior da mesma placa.");
  p("Índice = km/l do veículo ou motorista ÷ km/l esperado × 100. O km/l esperado é a média do mesmo modelo na frota inteira, no período do relatório (para motoristas, ponderada pelos litros em cada modelo que dirigiu).");
  p("Índice 100 = consumo igual à média do modelo. Acima de 100 = mais econômico; abaixo de 100 = gasta mais.");
  y += 6; h("Faixas de cores");
  ([[[30, 140, 70], "Verde — índice 100 ou mais: na média ou melhor."], [[210, 150, 0], "Amarelo — índice de 85 a 99: até 15% pior que a média."], [[190, 30, 30], "Vermelho — índice abaixo de 85: mais de 15% pior que a média."], [[170, 170, 170], "Cinza — sem dados suficientes para calcular."]] as [[number, number, number], string][]).forEach(([c, t]) => {
    doc.setFillColor(...c); doc.rect(M, y - 8, 12, 10, "F"); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(40); doc.text(t, M + 20, y); y += 15;
  });
  y += 6; h("Critérios das médias");
  [
    "Conta só combustível (diesel, gasolina, etanol, GNV). Arla, aditivos, óleo e outros itens vendidos à parte ficam fora de litros, km/l e custo.",
    "Veículo: média = soma do km rodado ÷ soma dos litros dos abastecimentos válidos da placa no período.",
    "Motorista: cada abastecimento conta para quem abasteceu; a média soma km rodado e litros desses abastecimentos.",
    "O primeiro abastecimento de cada placa (sem km anterior) e os sem km informado entram em litros e custo, mas não no km/l.",
    "A comparação é sempre com a média do mesmo modelo na frota inteira, para comparar contratos e veículos diferentes de forma justa.",
    "Ordenação: da melhor para a pior média (maior índice primeiro).",
  ].forEach((t) => p("• " + t));
}

/**
 * Relatório de médias por contrato: capa com o ranking dos contratos e, para cada contrato, uma seção com a logo
 * da Norauto à esquerda e a do cliente à direita, veículos e motoristas da melhor para a pior média (índice 100 = média do modelo).
 */
export async function gerarPdfContratos(o: { periodo: string; grupos: GrupoContrato[]; nomeContrato: (id: string | null) => string; evolucaoMes?: Map<string, PontoEvolucao[]>; evolucaoAno?: Map<string, PontoEvolucao[]>; periodoGraficos?: string; comparacao?: "periodo" | "mesAnterior" | "ambos"; limites?: LimitesVariacao }): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const cor = (i: number | null): [number, number, number] => (i == null ? [170, 170, 170] : i >= 100 ? [30, 140, 70] : i >= 85 ? [210, 150, 0] : [190, 30, 30]);
  const faixaPorPagina = new Map<number, Awaited<ReturnType<typeof faixaEmbutida>>>();
  const pag = () => doc.getNumberOfPages();
  const barra = (indice: number | null) => (d: { section: string; column: { index: number }; row: { index: number }; cell: { x: number; y: number; width: number; height: number } }, col: number, val: (i: number) => number | null) => {
    if (d.section !== "body" || d.column.index !== col) return; const v = val(d.row.index); if (v == null) return;
    doc.setFillColor(...cor(v)); doc.rect(d.cell.x + 4, d.cell.y + d.cell.height / 2 - 3, Math.min(1, v / 150) * (d.cell.width - 8), 6, "F"); void indice;
  };
  const titulo = (t: string, sub: string, i: number | null) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(20); doc.text(t, M, 76);
    if (i != null) { doc.setFillColor(...cor(i)); doc.roundedRect(W - M - 110, 62, 110, 20, 4, 4, "F"); doc.setTextColor(255); doc.setFontSize(10); doc.text(`Índice ${n(i, 0)}`, W - M - 55, 76, { align: "center" }); }
    doc.setTextColor(20); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(sub, M, 92);
  };
  const legenda = "Índice 100 = consumo na média do modelo na frota. Verde 100 ou mais · amarelo 85–99 · vermelho < 85. Só combustível (sem Arla, aditivos e óleo).";

  // Capa: ranking dos contratos
  faixaPorPagina.set(1, await faixaEmbutida(logos, null));
  titulo("Médias de veículos e motoristas por contrato", `${o.periodo} · Emitido em ${new Date().toLocaleString("pt-BR")}`, null);
  doc.setFontSize(8); doc.text(legenda, M, 106);
  const g = o.grupos;
  autoTable(doc, { startY: 114, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY },
    head: [["#", "Contrato", "Veículos", "Motoristas", "Litros", "Gasto", "Km rodado", "km/l", "Índice", ""]], columnStyles: { 9: { cellWidth: 140 } },
    body: g.map((x, i) => [`${i + 1}º`, o.nomeContrato(x.contractId), x.veiculos.length, x.motoristas.length, n(x.litros), brl(x.valor), x.km ? n(x.km) : "—", n(x.kml, 2), n(x.indice, 0), ""]),
    didDrawCell: (d) => barra(null)(d, 9, (i) => g[i]!.indice),
    didDrawPage: () => { if (!faixaPorPagina.has(pag())) faixaPorPagina.set(pag(), faixaPorPagina.get(1)!); } });

  const paginaEvolucao = (chave: string, nome: string, faixa: Awaited<ReturnType<typeof faixaEmbutida>>) => {
    if (!o.evolucaoMes?.has(chave) && !o.evolucaoAno?.has(chave)) return;
    doc.addPage(); faixaPorPagina.set(pag(), faixa);
    titulo(`Evolução — ${nome}`, `Barras: índice (100 = média do modelo) · Linha azul: km/l · ${o.periodoGraficos ?? "Últimos 24 meses e todos os anos com lançamento"}.`, null);
    graficoEvolucao(doc, M, 116, W - 2 * M, 210, "Evolução mensal", (o.evolucaoMes?.get(chave) ?? []).slice(-24));
    graficoEvolucao(doc, M, 346, W - 2 * M, 190, "Evolução anual", o.evolucaoAno?.get(chave) ?? []);
  };
  const paginaResumo = (modo: "periodo" | "mesAnterior") => {
  const vars = o.evolucaoMes ? variacaoContratos(o.evolucaoMes, modo) : [];
  if (vars.length) {
    doc.addPage(); faixaPorPagina.set(pag(), faixaPorPagina.get(1)!);
    titulo(modo === "periodo" ? "Resumo — maiores altas e quedas no período" : "Resumo — último mês × mês anterior", `${modo === "periodo" ? "Compara o primeiro e o último mês com km/l de cada contrato no período dos gráficos" : "Compara o último mês com km/l de cada contrato com o mês anterior com km/l"}. Verde = melhorou · vermelho = piorou.`, null);
    const sinal = (v: number | null, d: number, suf = "") => (v == null ? "—" : `${v >= 0 ? "+" : ""}${n(v, d)}${suf}`);
    const bloco = (t: string, lista: typeof vars, y: number) => {
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(20); doc.text(t, M, y);
      if (!lista.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(90); doc.text("Nenhum contrato nesta situação no período.", M, y + 14); return y + 34; }
      autoTable(doc, { startY: y + 6, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
        head: [["Contrato", "De", "Até", "Índice de", "Índice até", "Var. índice", "km/l de", "km/l até", "Var. km/l"]],
        body: lista.map((v) => [o.nomeContrato(v.contractId || null), rotPeriodo(v.de), rotPeriodo(v.ate), n(v.indiceDe, 0), n(v.indiceAte, 0), sinal(v.dIndice, 0), n(v.kmlDe, 2), n(v.kmlAte, 2), sinal(v.dKmlPct, 1, "%")]),
        didParseCell: (d) => { if (d.section === "body" && (d.column.index === 5 || d.column.index === 8)) { const v = lista[d.row.index]!; const x = d.column.index === 5 ? v.dIndice : v.dKmlPct; if (x != null) { d.cell.styles.textColor = x >= 0 ? [30, 140, 70] : [190, 30, 30]; d.cell.styles.fontStyle = "bold"; } } },
        didDrawPage: () => { if (!faixaPorPagina.has(pag())) faixaPorPagina.set(pag(), faixaPorPagina.get(1)!); } });
      return lastY() + 22;
    };
    const altas = vars.filter((v) => (v.dIndice ?? 0) > 0).slice(0, 5);
    const quedas = vars.filter((v) => (v.dIndice ?? 0) < 0).reverse().slice(0, 5);
    let y = 116;
    if (o.limites) {
      const al = alertasVariacaoContratos(vars, o.limites);
      y = bloco(`Alertas — variação acima de ${o.limites.indicePontos} pts no índice ou ${n(o.limites.kmlPct, 0)}% no km/l (${al.length})`, al, y);
    }
    y = bloco(`Maiores altas no índice (${altas.length})`, altas, y);
    y = bloco(`Maiores quedas no índice (${quedas.length})`, quedas, y);
    const kml = [...vars].filter((v) => v.dKmlPct != null).sort((a, b) => Math.abs(b.dKmlPct!) - Math.abs(a.dKmlPct!)).slice(0, 5);
    bloco("Maiores variações de km/l (alta ou queda)", kml, y);
  }
  };
  const cmp = o.comparacao ?? "periodo";
  if (cmp !== "mesAnterior") paginaResumo("periodo");
  if (cmp !== "periodo") paginaResumo("mesAnterior");
  paginaEvolucao("*", "frota toda", faixaPorPagina.get(1)!);

  for (const x of g) {
    doc.addPage();
    const faixa = await faixaEmbutida(logos, x.contractId ? { contractId: x.contractId } : null);
    faixaPorPagina.set(pag(), faixa);
    titulo(o.nomeContrato(x.contractId), `${x.veiculos.length} veículo(s) · ${x.motoristas.length} motorista(s) · ${n(x.litros)} L · ${brl(x.valor)} · ${x.km ? n(x.km) : "—"} km · ${n(x.kml, 2)} km/l · ${o.periodo}`, x.indice);
    const fim = () => { if (!faixaPorPagina.has(pag())) faixaPorPagina.set(pag(), faixa); };
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Veículos — da melhor para a pior média", M, 112);
    autoTable(doc, { startY: 118, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["#", "Placa", "Modelo", "Abast.", "Litros", "Gasto", "Km", "km/l", "Média modelo", "Índice", ""]], columnStyles: { 10: { cellWidth: 120 } },
      body: x.veiculos.map((v, i) => [`${i + 1}º`, v.placa, v.modelo, v.abastecimentos, n(v.litros), brl(v.valor), v.km ? n(v.km) : "—", n(v.kml, 2), n(v.kmlModelo, 2), n(v.indice, 0), ""]),
      didDrawCell: (d) => barra(null)(d, 10, (i) => x.veiculos[i]!.indice), didDrawPage: fim });
    let y = lastY() + 22; if (y > H - 120) { doc.addPage(); fim(); y = 80; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(20); doc.text("Motoristas — da melhor para a pior média", M, y);
    autoTable(doc, { startY: y + 6, margin: { left: M, right: M, top: 70 }, styles: { fontSize: 8 }, headStyles: { fillColor: NAVY },
      head: [["#", "Motorista", "Veículos", "Abast.", "Litros", "Gasto", "Km", "km/l", "Índice", ""]], columnStyles: { 9: { cellWidth: 140 } },
      body: x.motoristas.map((m, i) => [`${i + 1}º`, m.motorista, m.veiculos, m.abastecimentos, n(m.litros), brl(m.valor), m.km ? n(m.km) : "—", n(m.kml, 2), n(m.indice, 0), ""]),
      didDrawCell: (d) => barra(null)(d, 9, (i) => x.motoristas[i]!.indice), didDrawPage: fim });
    paginaEvolucao(x.contractId ?? "", o.nomeContrato(x.contractId), faixa);
  }
  paginaLegenda(doc as unknown as DocG); faixaPorPagina.set(pag(), faixaPorPagina.get(1)!);
  const total = pag();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); const f = faixaPorPagina.get(p) ?? faixaPorPagina.get(1)!; logos.desenharFaixaLogos(doc as never, f, { top: 14, margin: M });
    doc.setFontSize(8); doc.setTextColor(90); doc.text(legenda, M, H - 16); doc.text(`Página ${p} de ${total}`, W - M, H - 16, { align: "right" });
  }
  return doc.output("blob");
}
