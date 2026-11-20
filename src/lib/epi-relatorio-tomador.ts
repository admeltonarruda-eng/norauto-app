/** Relatório de controle de EPI e uniformes por tomador (cliente): método de controle, KPIs por cliente e relatórios de apoio. */
import {
  MOTIVO_LABEL, SITUACAO_CA_LABEL, emUso, kpisPorCategoria, estaAssinada, kpisPerformanceEpi, kpisPorTomador, situacaoAssinaturaEntrega, situacaoCa, situacaoTroca, tomadorDe,
  type AssinaturaEpi, type KpisCategoria, type EntregaEpi, type ItemEpi, type KpisEpi,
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
  let y = 0;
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

  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const nl = (v: number | null) => (v === null ? "—" : String(v).replace(".", ","));
  const novaPagSe = (alt: number) => { if (y > H - alt) { doc.addPage(); cabecalho(); y = TOP; } };
  /** Dois quadros lado a lado: EPI e Uniformes, cada um com seus próprios indicadores. */
  const quadrosCategoria = (e: KpisCategoria, u: KpisCategoria) => {
    const w = (W - 2 * M - 10) / 2;
    [e, u].forEach((k, i) => {
      const x = M + i * (w + 10);
      const linhas: [string, string, number | null][] = [
        ["Colaboradores com item em uso", fp(k.coberturaPct), k.coberturaPct],
        ["Entregas assinadas", fp(k.assinadasPct), k.assinadasPct],
        ["Trocas em dia", fp(k.trocasEmDiaPct), k.trocasEmDiaPct],
        ...(k.categoria === "epi" ? [["CA válido", fp(k.caValidoPct), k.caValidoPct] as [string, string, number | null]] : []),
        ["Trocas vencidas / próximas (30 d)", `${k.trocasVencidas} / ${k.trocasProximas}`, null],
        ["Entregas / peças em 12 meses", `${k.entregas12m} / ${k.pecas12m}`, null],
        ["Peças por colaborador (12 m)", nl(k.mediaPecasPorColab), null],
        ["Reposição por perda ou dano", fp(k.perdaDanoPct), null],
        ["Reposição antes do prazo", fp(k.trocaAntecipadaPct), null],
      ];
      const alt = 34 + 9 * 12;
      doc.setDrawColor(220); doc.setFillColor(247, 248, 252); doc.roundedRect(x, y, w, alt, 4, 4, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(k.categoria === "epi" ? "EPI" : "Uniformes", x + 8, y + 15);
      doc.setFontSize(13); doc.setTextColor(...cor(k.conformidadePct)); doc.text(fp(k.conformidadePct), x + w - 8, y + 16, { align: "right" });
      doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(110); doc.text("conformidade", x + w - 8, y + 25, { align: "right" });
      linhas.forEach(([l, v, n], j) => {
        const ly = y + 40 + j * 12;
        doc.setFontSize(7.5); doc.setTextColor(60); doc.setFont("helvetica", "normal"); doc.text(l, x + 8, ly);
        doc.setFont("helvetica", "bold"); if (n !== null) doc.setTextColor(...cor(n)); else doc.setTextColor(40); doc.text(v, x + w - 8, ly, { align: "right" });
      });
    });
    y += 34 + 9 * 12 + 20;
  };
  /** Barras de entregas por mês, EPI e uniformes lado a lado. */
  const grafico = (e: KpisCategoria, u: KpisCategoria) => {
    const alt = 80, x0 = M + 20, larg = W - 2 * M - 30;
    const max = Math.max(1, ...e.porMes.map((m) => m.entregas), ...u.porMes.map((m) => m.entregas));
    doc.setDrawColor(200); doc.line(x0, y + alt, x0 + larg, y + alt);
    const passo = larg / e.porMes.length, bw = Math.min(16, passo / 3);
    e.porMes.forEach((m, i) => {
      const cx = x0 + i * passo + passo / 2;
      [[m.entregas, NAVY], [u.porMes[i]?.entregas ?? 0, [120, 160, 220]]].forEach(([v, c], j) => {
        const h = ((v as number) / max) * (alt - 12);
        doc.setFillColor(...(c as [number, number, number])); doc.rect(cx - bw + j * bw, y + alt - h, bw - 1, h, "F");
        doc.setFontSize(6); doc.setTextColor(60); if (v) doc.text(String(v), cx - bw / 2 + j * bw, y + alt - h - 2, { align: "center" });
      });
      const [a, mm] = m.mes.split("-"); doc.setFontSize(7); doc.setTextColor(90); doc.text(`${MESES[Number(mm) - 1]}/${a.slice(2)}`, cx, y + alt + 10, { align: "center" });
    });
    doc.setFillColor(...NAVY); doc.rect(W - M - 120, y - 4, 7, 7, "F"); doc.setFontSize(7); doc.setTextColor(60); doc.text("EPI", W - M - 110, y + 2);
    doc.setFillColor(120, 160, 220); doc.rect(W - M - 80, y - 4, 7, 7, "F"); doc.text("Uniformes", W - M - 70, y + 2);
    y += alt + 30;
  };
  /** Pontos de atenção gerados a partir dos números. */
  const atencao = (e: KpisCategoria, u: KpisCategoria, k: KpisEpi) => {
    const l: string[] = [];
    if ((k.cadastroCompletoPct ?? 100) < 100) l.push(`Cadastro incompleto: ${fp(k.cadastroCompletoPct)} das fichas com todos os dados (CPF, função, matrícula, admissão).`);
    if ((e.coberturaPct ?? 100) < 100) l.push(`${fp(e.coberturaPct)} dos colaboradores com EPI em uso — verificar quem está sem entrega registrada.`);
    if ((u.coberturaPct ?? 100) < 100) l.push(`${fp(u.coberturaPct)} dos colaboradores com uniforme em uso.`);
    if (e.trocasVencidas + u.trocasVencidas) l.push(`${e.trocasVencidas} troca(s) de EPI e ${u.trocasVencidas} de uniforme vencida(s): programar entrega.`);
    if (e.caValidoPct !== null && e.caValidoPct < 100) l.push(`CA válido em ${fp(e.caValidoPct)} dos EPIs em uso — substituir itens com CA vencido ou sem CA.`);
    if ((e.perdaDanoPct ?? 0) >= 20) l.push(`Perda/dano representa ${fp(e.perdaDanoPct)} das reposições de EPI — reforçar orientação de guarda e uso.`);
    if ((k.assinadasPct ?? 100) < 100) l.push(`Assinaturas pendentes: ${fp(k.assinadasPct)} das entregas assinadas.`);
    if (!l.length) l.push("Nenhum ponto crítico: indicadores dentro da meta.");
    for (const t of l) { novaPagSe(40); y = texto(`•  ${t}`, y, 8, 40) + 2; }
    y += 6;
  };

  // Capa + método de controle
  cabecalho();
  y = TOP + 40;
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...NAVY);
  doc.text("Controle de EPI e Uniformes", W / 2, y, { align: "center" }); y += 22;
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(70);
  doc.text("Relatório por tomador de serviço", W / 2, y, { align: "center" }); y += 16;
  doc.setFontSize(9); doc.text(`Emitido em ${fd(p.hoje)} · ${grupos.length} cliente(s) · ${geral.ativos} colaborador(es) ativo(s)`, W / 2, y, { align: "center" }); y += 30;
  y = cards(geral, y) + 4;
  const ge = kpisPorCategoria({ ...base, colaboradores: ativosEscopo }, "epi"), gu = kpisPorCategoria({ ...base, colaboradores: ativosEscopo }, "uniforme");
  titulo("EPI × Uniformes", y + 6, 11); y += 14;
  quadrosCategoria(ge, gu);
  titulo("Como controlamos", y, 11); y += 14;
  for (const b of [
    "Ficha individual por colaborador conforme NR-6 e art. 158 da CLT, com nome, CPF, função, matrícula e admissão conferidos no cadastro.",
    "Cada entrega registra item, CA, quantidade, tamanho, motivo, responsável e data prevista de troca, calculada pelo prazo de uso de cada item.",
    "Assinatura do colaborador por link no celular (WhatsApp), com conferência de CPF, imagem da assinatura e código de integridade do conteúdo assinado.",
    "Fichas antigas em papel são digitalizadas e anexadas como original imutável; correções só por anulação justificada, registrada em trilha de auditoria.",
    "Número do CA conferido na base oficial do Ministério do Trabalho (CAEPI), com alerta de CA vencido ou a vencer.",
    "Uniformes controlados por tamanho, com estoque por filial, baixa automática na entrega e sugestão de reposição pelo consumo médio.",
    "Indicadores acompanhados por cliente e por filial; faixas: verde a partir de 95%, amarelo a partir de 80%, vermelho abaixo de 80%.",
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
    const ce = kpisPorCategoria({ ...base, colaboradores: colabs }, "epi"), cu = kpisPorCategoria({ ...base, colaboradores: colabs }, "uniforme");
    titulo("Indicadores separados — EPI e Uniformes", y + 4, 10); y += 12;
    quadrosCategoria(ce, cu);
    novaPagSe(150);
    titulo("Análise de performance — entregas por mês (últimos 6 meses)", y, 10); y += 16;
    grafico(ce, cu);
    novaPagSe(120);
    titulo("Motivos das entregas (12 meses)", y, 10); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: [240, 241, 248], textColor: 30, fontSize: 7 }, styles: { fontSize: 7, cellPadding: 2.5, halign: "center" }, columnStyles: { 0: { halign: "left" } },
      head: [["Motivo", "EPI", "% EPI", "Uniformes", "% Unif."]],
      body: (() => { const ms = [...new Set([...ce.porMotivo, ...cu.porMotivo].map((m) => m.motivo))]; const q = (k: KpisCategoria, m: string) => k.porMotivo.find((x) => x.motivo === m)?.qtd ?? 0;
        return ms.length ? ms.map((m) => [MOTIVO_LABEL[m], String(q(ce, m)), fp(ce.entregas12m ? Math.round((q(ce, m) / ce.entregas12m) * 1000) / 10 : null), String(q(cu, m)), fp(cu.entregas12m ? Math.round((q(cu, m) / cu.entregas12m) * 1000) / 10 : null)])
          : [[{ content: "Sem entregas nos últimos 12 meses.", colSpan: 5, styles: { textColor: 120 } }]]; })(),
      didDrawPage: () => cabecalho(),
    });
    y = lastY() + 14;
    novaPagSe(80);
    titulo("Pontos de atenção e plano", y, 10); y += 12;
    atencao(ce, cu, g.kpis);
    novaPagSe(120);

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

    const trocas = uso.map((e) => ({ e, s: situacaoTroca(e.troca_prevista, p.hoje) })).filter((x) => x.s !== "sem_prazo")
      .sort((a, b) => (a.e.troca_prevista ?? "").localeCompare(b.e.troca_prevista ?? ""));
    const nome = new Map(colabs.map((c) => [c.id, c.nome]));
    if (y > H - 120) { doc.addPage(); cabecalho(); y = TOP; }
    titulo("Programação de trocas (vermelho = vencida · amarelo = próxima · verde = em dia)", y, 10); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP }, theme: "grid",
      headStyles: { fillColor: [240, 241, 248], textColor: 30, fontSize: 7 }, styles: { fontSize: 7, cellPadding: 2.5 },
      head: [["Colaborador", "Item", "Tipo", "Entregue em", "Troca prevista", "Situação"]],
      body: trocas.length ? trocas.map(({ e, s }) => [nome.get(e.colaborador_id) ?? "—", e.item_nome, e.categoria === "epi" ? "EPI" : "Uniforme", fd(e.entregue_em), fd(e.troca_prevista), s === "vencida" ? "Vencida" : s === "proxima" ? "Próxima" : "Em dia"])
        : [[{ content: "Nenhuma entrega com prazo de troca.", colSpan: 6, styles: { halign: "center", textColor: 120 } }]],
      didParseCell: (d) => { if (d.section === "body" && (d.column.index === 4 || d.column.index === 5)) { const r = d.row.raw as string[]; const v = r?.[5]; if (!v || r.length < 6) return; d.cell.styles.fontStyle = "bold"; d.cell.styles.textColor = v === "Vencida" ? VERMELHO : v === "Próxima" ? AMARELO : VERDE; } },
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
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "EPI por tomador" });
  return doc.output("blob");
}
