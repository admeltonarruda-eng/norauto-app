/** Relatório de controle de EPI e uniformes por tomador (cliente): método de controle, KPIs por cliente e relatórios de apoio. */
import {
  SITUACAO_CA_LABEL, emUso, estaAssinada, kpisPerformanceEpi, kpisPorTomador, situacaoAssinaturaEntrega, situacaoCa, situacaoTroca, tomadorDe,
  type AssinaturaEpi, type EntregaEpi, type ItemEpi, type KpisEpi,
} from "./epi";

type Colab = { id: string; nome: string; funcao: string | null; matricula: string | null; cpf: string | null; admissao: string | null; ativo: boolean; tomador: string | null; filial_id: string | null; contract_id: string | null };
export type RelatorioTomadorInput = {
  colaboradores: Colab[]; entregas: (EntregaEpi & { ficha_importada_id?: string | null; anulada_em?: string | null })[];
  assinaturas: AssinaturaEpi[]; itens: ItemEpi[]; hoje: string; tomadores?: string[]; filialNome: (id: string | null) => string | null;
};

const NAVY: [number, number, number] = [37, 38, 122];
const VERDE: [number, number, number] = [22, 128, 61];
const AMARELO: [number, number, number] = [180, 120, 0];
const VERMELHO: [number, number, number] = [200, 30, 30];
const M = 36;
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const fp = (v: number | null) => (v === null ? "—" : `${String(v).replace(".", ",")}%`);
const cor = (v: number | null): [number, number, number] => (v === null ? [120, 120, 120] : v >= 95 ? VERDE : v >= 80 ? AMARELO : VERMELHO);

export async function gerarRelatorioTomadorPdf(p: RelatorioTomadorInput): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const TOP = 72;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const base = { entregas: p.entregas, assinaturas: p.assinaturas, itens: p.itens, hoje: p.hoje };
  const grupos = kpisPorTomador({ ...base, colaboradores: p.colaboradores }).filter((g) => !p.tomadores?.length || p.tomadores.includes(g.tomador));
  const ativosEscopo = p.colaboradores.filter((c) => grupos.some((g) => g.tomador === tomadorDe(c)));
  const geral = kpisPerformanceEpi({ ...base, colaboradores: ativosEscopo });
  const faixaNorauto = await logos.prepararFaixaLogos(null);
  let faixa = faixaNorauto;
  const cabecalho = () => { logos.desenharFaixaLogos(doc, faixa, { margin: M, top: 16, altura: 30 }); };
  const titulo = (t: string, y: number, tam = 13) => { doc.setFont("helvetica", "bold"); doc.setFontSize(tam); doc.setTextColor(...NAVY); doc.text(t, M, y); };
  const texto = (t: string, y: number, tam = 8.5, c = 50) => { doc.setFont("helvetica", "normal"); doc.setFontSize(tam); doc.setTextColor(c); const l = doc.splitTextToSize(t, W - 2 * M); doc.text(l, M, y); return y + l.length * (tam + 2.5); };
  const cards = (k: KpisEpi, y: number) => {
    const lista: [string, number | null][] = [["Conformidade", k.conformidadePct], ["Cadastro completo", k.cadastroCompletoPct], ["Com EPI em uso", k.coberturaEpiPct], ["Entregas assinadas", k.assinadasPct], ["Trocas em dia", k.trocasEmDiaPct], ["CA válido", k.caValidoPct]];
    const w = (W - 2 * M - 5 * 6) / 6;
    lista.forEach(([l, v], i) => {
      const x = M + i * (w + 6);
      doc.setDrawColor(220); doc.setFillColor(247, 248, 252); doc.roundedRect(x, y, w, 46, 4, 4, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...cor(v)); doc.text(fp(v), x + w / 2, y + 22, { align: "center" });
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(80); doc.text(l, x + w / 2, y + 37, { align: "center" });
    });
    return y + 56;
  };

  // Capa + método de controle
  cabecalho();
  let y = TOP + 40;
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...NAVY);
  doc.text("Controle de EPI e Uniformes", W / 2, y, { align: "center" }); y += 22;
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(70);
  doc.text("Relatório por tomador de serviço", W / 2, y, { align: "center" }); y += 16;
  doc.setFontSize(9); doc.text(`Emitido em ${fd(p.hoje)} · ${grupos.length} cliente(s) · ${geral.ativos} colaborador(es) ativo(s)`, W / 2, y, { align: "center" }); y += 30;
  y = cards(geral, y) + 10;
  titulo("Como controlamos", y, 11); y += 14;
  for (const b of [
    "Ficha individual por colaborador conforme NR-6 e art. 158 da CLT, com nome, CPF, função, matrícula e admissão conferidos no cadastro.",
    "Cada entrega registra item, CA, quantidade, tamanho, motivo, responsável e data prevista de troca, calculada pelo prazo de uso de cada item.",
    "Assinatura do colaborador por link no celular (WhatsApp), com conferência de CPF, imagem da assinatura e código de integridade do conteúdo assinado.",
    "Fichas antigas em papel são digitalizadas e anexadas como original imutável; correções só por anulação justificada, registrada em trilha de auditoria.",
    "Número do CA conferido na base oficial do Ministério do Trabalho (CAEPI), com alerta de CA vencido ou a vencer.",
    "Uniformes controlados por tamanho, com estoque por filial, baixa automática na entrega e sugestão de reposição pelo consumo médio.",
    "Indicadores acompanhados por cliente e por filial; faixas: verde ≥ 95%, amarelo ≥ 80%, vermelho abaixo de 80%.",
  ]) { y = texto(`•  ${b}`, y, 8.5, 40) + 3; }
  y += 8;
  titulo("Indicadores por cliente", y, 11); y += 6;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7.5, halign: "center" }, styles: { fontSize: 7.5, cellPadding: 3, halign: "center" },
    columnStyles: { 0: { halign: "left", cellWidth: 130 } },
    head: [["Cliente (tomador)", "Ativos", "Conformidade", "Cadastro", "Com EPI", "Assinadas", "Trocas em dia", "CA válido", "Dias p/ assinar"]],
    body: grupos.map((g) => [g.tomador, String(g.kpis.ativos), fp(g.kpis.conformidadePct), fp(g.kpis.cadastroCompletoPct), fp(g.kpis.coberturaEpiPct), fp(g.kpis.assinadasPct), fp(g.kpis.trocasEmDiaPct), fp(g.kpis.caValidoPct), g.kpis.diasMedioAssinatura === null ? "—" : String(g.kpis.diasMedioAssinatura).replace(".", ",")]),
    didParseCell: (d) => { if (d.section === "body" && d.column.index >= 2 && d.column.index <= 7) { const v = parseFloat(String(d.cell.raw).replace(",", ".")); if (!isNaN(v)) { d.cell.styles.textColor = cor(v); d.cell.styles.fontStyle = "bold"; } } },
    didDrawPage: () => cabecalho(),
  });

  // Uma seção por cliente
  const itemPor = new Map(p.itens.map((i) => [i.id, i]));
  for (const g of grupos) {
    const colabs = p.colaboradores.filter((c) => c.ativo && tomadorDe(c) === g.tomador).sort((a, b) => a.nome.localeCompare(b.nome));
    const ids = new Set(colabs.map((c) => c.id));
    const ents = p.entregas.filter((e) => ids.has(e.colaborador_id) && !e.anulada_em);
    const uso = emUso(ents);
    const ref = colabs.find((c) => c.contract_id);
    faixa = await logos.prepararFaixaLogos(ref?.contract_id ? { contractId: ref.contract_id } : { nome: g.tomador === "Sem tomador" ? null : g.tomador });
    doc.addPage(); cabecalho();
    y = TOP;
    titulo(g.tomador, y, 15); y += 14;
    y = texto(`${g.kpis.ativos} colaborador(es) ativo(s) · ${g.kpis.entregas12m} entrega(s) nos últimos 12 meses · ${g.kpis.fichasDigitalizadas} ficha(s) antiga(s) digitalizada(s)`, y, 8.5, 80) + 4;
    y = cards(g.kpis, y);

    titulo("Situação por colaborador", y + 6, 10); y += 10;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7, halign: "center" }, styles: { fontSize: 7, cellPadding: 2.5, halign: "center" },
      columnStyles: { 0: { halign: "left", cellWidth: 120 }, 1: { halign: "left", cellWidth: 95 }, 2: { halign: "left" } },
      head: [["Colaborador", "Função", "Filial", "EPI em uso", "Uniformes", "Trocas vencidas", "Sem assinatura", "Situação"]],
      body: colabs.map((c) => {
        const u = uso.filter((e) => e.colaborador_id === c.id);
        const venc = u.filter((e) => situacaoTroca(e.troca_prevista, p.hoje) === "vencida").length;
        const semAss = ents.filter((e) => e.colaborador_id === c.id && !estaAssinada(situacaoAssinaturaEntrega(e, p.assinaturas))).length;
        const epi = u.filter((e) => e.categoria === "epi").length;
        const sit = !epi ? "Sem EPI" : venc ? "Troca vencida" : semAss ? "Assinatura pendente" : "Conforme";
        return [c.nome, c.funcao ?? "—", p.filialNome(c.filial_id) ?? "—", String(epi), String(u.filter((e) => e.categoria === "uniforme").length), String(venc), String(semAss), sit];
      }),
      didParseCell: (d) => { if (d.section === "body" && d.column.index === 7) { d.cell.styles.fontStyle = "bold"; d.cell.styles.textColor = d.cell.raw === "Conforme" ? VERDE : d.cell.raw === "Assinatura pendente" ? AMARELO : VERMELHO; } },
      didDrawPage: () => cabecalho(),
    });
    y = lastY() + 16;

    const trocas = uso.map((e) => ({ e, s: situacaoTroca(e.troca_prevista, p.hoje) })).filter((x) => x.s === "vencida" || x.s === "proxima")
      .sort((a, b) => (a.e.troca_prevista ?? "").localeCompare(b.e.troca_prevista ?? ""));
    const nome = new Map(colabs.map((c) => [c.id, c.nome]));
    if (y > H - 120) { doc.addPage(); cabecalho(); y = TOP; }
    titulo("Programação de trocas (vencidas e próximas)", y, 10); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: [240, 241, 248], textColor: 30, fontSize: 7 }, styles: { fontSize: 7, cellPadding: 2.5 },
      head: [["Colaborador", "Item", "Tipo", "Entregue em", "Troca prevista", "Situação"]],
      body: trocas.length ? trocas.map(({ e, s }) => [nome.get(e.colaborador_id) ?? "—", e.item_nome, e.categoria === "epi" ? "EPI" : "Uniforme", fd(e.entregue_em), fd(e.troca_prevista), s === "vencida" ? "Vencida" : "Próxima"])
        : [[{ content: "Nenhuma troca vencida ou próxima.", colSpan: 6, styles: { halign: "center", textColor: 120 } }]],
      didDrawPage: () => cabecalho(),
    });
    y = lastY() + 16;

    // Itens em uso: quantidade, CA e situação do CA
    const porItem = new Map<string, { nome: string; cat: string; qtd: number; pessoas: Set<string>; ca: string; sit: string }>();
    for (const e of uso) {
      const i = itemPor.get(e.item_id);
      const r = porItem.get(e.item_id) ?? { nome: e.item_nome, cat: e.categoria === "epi" ? "EPI" : "Uniforme", qtd: 0, pessoas: new Set<string>(), ca: e.categoria === "epi" ? (i?.ca_numero ?? e.ca_numero ?? "sem CA") : "—", sit: i ? SITUACAO_CA_LABEL[situacaoCa(i, p.hoje)] : "—" };
      r.qtd += e.quantidade; r.pessoas.add(e.colaborador_id); porItem.set(e.item_id, r);
    }
    if (y > H - 120) { doc.addPage(); cabecalho(); y = TOP; }
    titulo("Itens em uso e validade do CA", y, 10); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: [240, 241, 248], textColor: 30, fontSize: 7 }, styles: { fontSize: 7, cellPadding: 2.5 },
      head: [["Item", "Tipo", "Colaboradores", "Quantidade", "CA", "Situação do CA"]],
      body: porItem.size ? [...porItem.values()].sort((a, b) => a.cat.localeCompare(b.cat) || a.nome.localeCompare(b.nome)).map((r) => [r.nome, r.cat, String(r.pessoas.size), String(r.qtd), r.ca, r.sit])
        : [[{ content: "Nenhum item em uso.", colSpan: 6, styles: { halign: "center", textColor: 120 } }]],
      didDrawPage: () => cabecalho(),
    });
  }

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Controle de EPI e Uniformes por tomador · Norauto · emitido em ${fd(p.hoje)}`, M, H - 20);
    doc.text(`Página ${i} de ${total}`, W - M, H - 20, { align: "right" });
  }
  return doc.output("blob");
}
