// PDF e Excel da Repactuação Contratual de Combustível (gerados no navegador). Cálculos só em repactuacao-combustivel.
import { MOTIVO_LABEL, COMPARACAO_LABEL, type Atribuicao, type Comparacao, type ContratoRepac, type LinhaMes, type LinhaPreco, type LinhaVeiculoRepac, type Memoria, type Soma, type ItemRepactuado } from "./repactuacao-combustivel";
import { produtoPreco } from "./preco-medio";
import { formatarCnpj, periodoPresumido, totaisNotas, type AnaliseNotas, type NotaNfe } from "./nfe-combustivel";

export type DadosRepactuacao = {
  contrato: ContratoRepac & { empresa_norauto?: string | null; objeto?: string | null };
  meses: string[]; produto: string; comparacao: Comparacao;
  total: Soma; porMes: LinhaMes[]; porProduto: (Soma & { produto: string })[]; porVeiculo: LinhaVeiculoRepac[]; hist: LinhaPreco[];
  memoria: Memoria;
  aplicacao: { linhas: ItemRepactuado[]; atual: number; novo: number; diferencaMensal: number };
  dataAplicacao: string | null; mesesRetro: number; retroativo: number;
  incluidos: Atribuicao[]; excluidos: Atribuicao[]; observacao: string;
  /** Notas fiscais do posto no período (aumento NF a NF e conferência com o sistema). */
  notas?: AnaliseNotas | null; notasAnexadas?: boolean;
  /** O.S. abertas com este contrato no período (contrato gravado na abertura). */
  ordens?: OsRepac[];
};
export type OsRepac = { numero: number; placa: string; tipo: string; servico: string; status: string; aberta_em: string; data_agendada: string | null; fornecedor: string | null; km_abertura: number | null };
const TIPO_OS: Record<string, string> = { preventiva: "Preventiva", corretiva: "Corretiva" };
const STATUS_OS: Record<string, string> = { aberta: "Aberta", em_execucao: "Em execução", concluida: "Concluída", cancelada: "Cancelada" };

const pctS = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${pct(v)}`);
const quinzena = (nota: NotaNfe) => { const p = periodoPresumido(nota.emissao); return `${dataBr(p.inicio).slice(0, 5)} a ${dataBr(p.fim)}`; };
const SITUACAO: Record<string, string> = { confere: "Confere", diferenca: "Diferença", parcial: "Sistema incompleto", sem_lancamentos: "Sem lançamentos" };

const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const mesExtenso = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const dataBr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const NAVY: [number, number, number] = [37, 38, 122];

export async function gerarPdfRepactuacao(d: DadosRepactuacao): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos({ contractId: d.contrato.id, cnpj: d.contrato.cnpj, nome: d.contrato.contratada });
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const ultimoY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  let y = 0;
  const topo = () => { logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: M, altura: 30 }); };
  const garantir = (alt: number) => { if (y + alt > H - 40) { doc.addPage(); topo(); y = 64; } };
  const titulo = (t: string) => { garantir(40); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...NAVY); doc.text(t, M, y); y += 8; };
  const paragrafo = (t: string) => { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(30); const ls = doc.splitTextToSize(t, W - 2 * M); garantir(ls.length * 11 + 4); doc.text(ls, M, y); y += ls.length * 11 + 6; };
  const tabela = (head: string[], body: (string | number)[][], opts: { direita?: number[]; negrito?: boolean } = {}) => {
    autoTable(doc, {
      startY: y + 4, margin: { left: M, right: M, top: 60 }, head: [head], body,
      styles: { fontSize: 7.5, cellPadding: 2.5 }, headStyles: { fillColor: NAVY, fontSize: 7.5 },
      columnStyles: Object.fromEntries((opts.direita ?? []).map((i) => [i, { halign: "right" as const }])),
      didParseCell: (c) => { if (c.section === "head" && (opts.direita ?? []).includes(c.column.index)) c.cell.styles.halign = "right"; if (opts.negrito && c.section === "body" && c.row.index === body.length - 1) c.cell.styles.fontStyle = "bold"; },
      didDrawPage: () => topo(),
    });
    y = ultimoY() + 16;
  };

  topo();
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(...NAVY);
  doc.text("Repactuação Contratual de Combustível", W / 2, 64, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(50);
  doc.text(`${d.contrato.contratada} · Contrato ${d.contrato.numero_contrato}${d.contrato.cnpj ? ` · CNPJ ${d.contrato.cnpj}` : ""}`, W / 2, 78, { align: "center", maxWidth: W - 2 * M });
  doc.text(`Período analisado: ${mesExtenso(d.meses[0])} a ${mesExtenso(d.meses[d.meses.length - 1])} (12 meses)${d.contrato.empresa_norauto ? ` · ${d.contrato.empresa_norauto}` : ""}`, W / 2, 90, { align: "center" });
  y = 112;

  titulo("1. Gastos com combustível do contrato nos últimos 12 meses");
  tabela(["Abastecimentos", "Litros", "Valor gasto", "Preço médio (R$/L)", "Veículos", "Média mensal"],
    [[n(d.total.abastecimentos), n(d.total.litros, 1), brl(d.total.valor), n(d.total.precoMedio, 3), n(d.porVeiculo.length), brl(d.total.valor / 12)]], { direita: [0, 1, 2, 3, 4, 5] });
  tabela(["Mês", "Abastecimentos", "Litros", "Valor", "R$/L médio"],
    [...d.porMes.map((m) => [mesExtenso(m.mes), m.abastecimentos ? n(m.abastecimentos) : "—", m.litros ? n(m.litros, 1) : "—", m.valor ? brl(m.valor) : "sem lançamentos", n(m.precoMedio, 3)]),
      ["Total", n(d.total.abastecimentos), n(d.total.litros, 1), brl(d.total.valor), n(d.total.precoMedio, 3)]], { direita: [1, 2, 3, 4], negrito: true });
  tabela(["Produto", "Abastecimentos", "Litros", "Valor", "R$/L médio", "% do gasto"],
    d.porProduto.map((p) => [p.produto, n(p.abastecimentos), n(p.litros, 1), brl(p.valor), n(p.precoMedio, 3), d.total.valor ? pct(p.valor / d.total.valor) : "—"]), { direita: [1, 2, 3, 4, 5] });

  titulo(`2. Histórico dos preços do ${d.produto} (R$/litro)`);
  paragrafo("Preço médio ponderado (valor ÷ litros) dos abastecimentos do contrato em cada quinzena (1ª: dias 1 a 15; 2ª: dia 16 ao fim do mês).");
  tabela(["Mês", "1ª Quinzena", "2ª Quinzena"], d.hist.map((h) => [mesExtenso(h.mes), h.q1 ? `R$ ${n(h.q1.preco, 2)}` : "—", h.q2 ? `R$ ${n(h.q2.preco, 2)}` : "—"]), { direita: [1, 2] });
  const mm = d.memoria;
  const nt = d.notas;
  const resumoNf = nt?.principal?.resumo ?? null;
  if (mm.precoBase != null && mm.precoComparado != null) {
    paragrafo(`Conforme demonstrado, o ${d.produto} passou de R$ ${n(mm.precoBase, 2)} por litro (${mm.baseRotulo}) para R$ ${n(mm.precoComparado, 2)} (${mm.comparadoRotulo}), representando uma variação de ${pct(mm.variacaoCalculada)} em relação ao preço inicial. Critério de comparação: ${COMPARACAO_LABEL[d.comparacao].toLowerCase()}.`);
  }

  titulo("3. Memória de cálculo do impacto contratual");
  tabela(["Descrição", "Percentual"], [
    ...(resumoNf ? [[`Aumento do ${d.produto} pelas notas fiscais (NF ${resumoNf.inicial.nota.numero} a NF ${resumoNf.final.nota.numero})`, pctS(resumoNf.aumento)]] : []),
    [`Variação do ${d.produto} considerada${mm.manual ? " (informada)" : ""}`, pct(mm.variacao)],
    [`Participação do ${d.produto} na composição contratual`, pct(mm.participacao)],
    ["Impacto calculado sobre o contrato", pct(mm.impacto)],
  ], { direita: [1], negrito: true });
  paragrafo(`O resultado decorre da aplicação da variação do combustível sobre sua representatividade na composição contratual: ${pct(mm.variacao)} × ${pct(mm.participacao)} = ${pct(mm.impacto)}.`);

  titulo("4. Aplicação da repactuação nos valores contratuais");
  tabela(["Descrição", "Valor atual (R$)", "Repactuação", "Novo valor (R$)", "Diferença mensal"], [
    ...d.aplicacao.linhas.map((l) => [l.descricao, n(l.valor, 2), pct(mm.impacto), n(l.novo, 2), n(l.diferenca, 2)]),
    ["Total mensal", n(d.aplicacao.atual, 2), pct(mm.impacto), n(d.aplicacao.novo, 2), n(d.aplicacao.diferencaMensal, 2)],
  ], { direita: [1, 2, 3, 4], negrito: true });
  if (d.dataAplicacao) paragrafo(`Aplicação dos novos valores a partir de ${dataBr(d.dataAplicacao)}. Retroativo acumulado até ${mesExtenso(d.meses[d.meses.length - 1])}: ${d.mesesRetro} mês(es) × ${brl(d.aplicacao.diferencaMensal)} = ${brl(d.retroativo)}.`);
  if (d.observacao.trim()) paragrafo(d.observacao.trim());

  if (nt && nt.notas.length) {
    titulo(`5. Notas fiscais de combustível do período e aumento do ${d.produto}`);
    const tt = totaisNotas(nt.validas);
    paragrafo(`${nt.validas.length} nota(s) válida(s): somatório de ${n(tt.litros, 2)} litros, média do litro ${tt.precoMedio == null ? "—" : `R$ ${n(tt.precoMedio, 4)}`}, valor total ${brl(tt.valorNotas)}${nt.soDoContrato ? ", dos postos onde o contrato abasteceu" : ""}. Quinzena coberta: nota emitida até o dia 10 = 2ª quinzena do mês anterior; depois do dia 10 = 1ª quinzena do mês. "No sistema" = abastecimentos lançados no mesmo posto na quinzena (todos os contratos).`);
    if (resumoNf) paragrafo(`Pelas notas fiscais, o ${d.produto} passou de R$ ${n(resumoNf.inicial.preco, 4)} (NF ${resumoNf.inicial.nota.numero}, ${dataBr(resumoNf.inicial.nota.emissao)}) para R$ ${n(resumoNf.final.preco, 4)} (NF ${resumoNf.final.nota.numero}, ${dataBr(resumoNf.final.nota.emissao)}): aumento de ${pctS(resumoNf.aumento)}. O maior preço foi R$ ${n(resumoNf.maior.preco, 4)} (NF ${resumoNf.maior.nota.numero}), ${pctS(resumoNf.aumentoAteMaior)} sobre a primeira nota.`);
    for (const a of nt.anuladas) paragrafo(`NF ${a.nota.numero} (${brl(a.nota.valor_total)}) foi anulada pela nota de estorno ${a.estornoPor.numero} e não entra na soma nem no aumento.`);
    const evo = new Map(nt.evolucao.flatMap((e) => e.linhas.map((l) => [l.nota.chave, l] as const)));
    const conf = new Map(nt.conferencias.map((c) => [c.nota.chave, c]));
    tabela(["NF", "Emissão", "Quinzena", "Valor NF", "Litros", "R$/L", "vs anterior", "Acumulado", "No sistema", "Diferença", "Conferência"],
      [...nt.validas].sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero).map((x) => {
        const e = evo.get(x.chave); const c = conf.get(x.chave);
        return [String(x.numero), dataBr(x.emissao), quinzena(x), brl(x.valor_total), e ? n(e.quantidade, 1) : "—", e ? n(e.preco, 4) : "—", e ? pctS(e.variacaoAnterior) : "—", e ? pctS(e.variacaoAcumulada) : "—",
          c?.sistema.lancamentos ? brl(c.sistema.valor) : "—", c?.sistema.lancamentos ? brl(c.diferenca) : "—",
          c ? `${SITUACAO[c.situacao]}${c.situacao === "diferenca" ? ` ${pctS(c.diferencaPct)}` : ""}${c.quinzenaQueBate ? ` · bate com ${dataBr(c.quinzenaQueBate.inicio).slice(0, 5)}–${dataBr(c.quinzenaQueBate.fim).slice(0, 5)}` : ""}` : "—"];
      }), { direita: [3, 4, 5, 6, 7, 8, 9] });
    if (d.notasAnexadas) paragrafo("Os PDFs das notas fiscais (DANFE) estão anexados ao final deste relatório, em ordem de emissão.");
  }

  titulo(`${nt && nt.notas.length ? 6 : 5}. Gastos por veículo`);
  tabela(["Placa", "Abast.", "Litros", "Valor", "R$/L", "Km rodados", "km/l", "R$/km"],
    d.porVeiculo.map((v) => [v.placa, n(v.abastecimentos), n(v.litros, 1), brl(v.valor), n(v.precoMedio, 3), n(v.kmRodado), n(v.kml, 2), n(v.custoKm, 2)]), { direita: [1, 2, 3, 4, 5, 6, 7] });
  if (d.ordens?.length) {
    titulo(`${nt && nt.notas.length ? 7 : 6}. Ordens de serviço abertas com o contrato`);
    const prev = d.ordens.filter((o) => o.tipo === "preventiva").length;
    paragrafo(`${d.ordens.length} O.S. no período (${prev} preventiva(s), ${d.ordens.length - prev} corretiva(s)). O contrato é o do veículo no dia da abertura.`);
    tabela(["O.S.", "Abertura", "Placa", "Tipo", "Serviço", "Agendada", "Fornecedor", "Km", "Status"],
      d.ordens.map((o) => [String(o.numero), dataBr(o.aberta_em.slice(0, 10)), o.placa, TIPO_OS[o.tipo] ?? o.tipo, o.servico, dataBr(o.data_agendada), o.fornecedor ?? "—", n(o.km_abertura), STATUS_OS[o.status] ?? o.status]), { direita: [7] });
  }
  if (d.excluidos.length) {
    const v = d.excluidos.reduce((s, a) => s + (Number(a.lanc.valor_total) || 0), 0);
    paragrafo(`Fora deste relatório: ${d.excluidos.length} abastecimento(s) de veículos que hoje estão no contrato, mas na data estavam como reserva/disponível ou foram lançados para outro cliente (${brl(v)}). A lista completa está no Excel.`);
  }

  garantir(90);
  y += 40;
  doc.setDrawColor(120); doc.setFontSize(8); doc.setTextColor(40);
  const larg = (W - 2 * M - 40) / 2;
  doc.line(M, y, M + larg, y); doc.line(M + larg + 40, y, W - M, y);
  doc.text("Elaborado por", M + larg / 2, y + 11, { align: "center" });
  doc.text("Aprovado por (gerente geral)", M + larg + 40 + larg / 2, y + 11, { align: "center" });

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(120); doc.text(`Norauto Gestão · gerado em ${new Date().toLocaleString("pt-BR")} · página ${i} de ${total}`, M, H - 16); }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Repactuação de combustível" });
  return doc.output("blob");
}

export async function gerarExcelRepactuacao(d: DadosRepactuacao): Promise<Blob> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const cab = (ws: import("exceljs").Worksheet, row: number, cols: string[], larg: number[]) => {
    const r = ws.getRow(row);
    cols.forEach((c, i) => { const cell = r.getCell(i + 1); cell.value = c; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25267A" } }; });
    larg.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  };
  const mm = d.memoria;
  const nt = d.notas;
  const res = wb.addWorksheet("Resumo");
  res.getCell("A1").value = `Repactuação Contratual de Combustível · ${d.contrato.contratada} · Contrato ${d.contrato.numero_contrato}`;
  res.getCell("A1").font = { bold: true, size: 12 };
  res.getCell("A2").value = `Período: ${mesExtenso(d.meses[0])} a ${mesExtenso(d.meses[d.meses.length - 1])} · combustível de referência: ${d.produto}`;
  const linhasRes: [string, number | string | null, string?][] = [
    ["Abastecimentos", d.total.abastecimentos], ["Litros", d.total.litros, "#,##0.00"], ["Valor gasto (R$)", d.total.valor, "#,##0.00"], ["Preço médio (R$/L)", d.total.precoMedio, "#,##0.000"],
    ["", null], [`Preço base do ${d.produto} (${mm.baseRotulo})`, mm.precoBase, "#,##0.000"], [`Preço comparado (${mm.comparadoRotulo})`, mm.precoComparado, "#,##0.000"],
    ["Variação calculada", mm.variacaoCalculada, "0.00%"], [`Variação considerada${mm.manual ? " (informada)" : ""}`, mm.variacao, "0.00%"],
    ["Participação na composição contratual", mm.participacao, "0.00%"], ["Impacto sobre o contrato", mm.impacto, "0.00%"],
    ["", null], ["Valor mensal atual (R$)", d.aplicacao.atual, "#,##0.00"], ["Novo valor mensal (R$)", d.aplicacao.novo, "#,##0.00"], ["Diferença mensal (R$)", d.aplicacao.diferencaMensal, "#,##0.00"],
    ["Aplicação a partir de", dataBr(d.dataAplicacao)], ["Meses de retroativo", d.mesesRetro], ["Retroativo acumulado (R$)", d.retroativo, "#,##0.00"],
  ];
  linhasRes.forEach(([a, b, f], i) => { const r = res.getRow(4 + i); r.getCell(1).value = a; r.getCell(2).value = b; if (f) r.getCell(2).numFmt = f; });
  res.getColumn(1).width = 50; res.getColumn(2).width = 18;
  let y = 4 + linhasRes.length + 2;
  cab(res, y, ["Descrição", "Valor atual (R$)", "Repactuação", "Novo valor (R$)", "Diferença (R$)"], [50, 18, 14, 18, 16]);
  d.aplicacao.linhas.forEach((l) => { y++; const r = res.getRow(y); r.values = [l.descricao, l.valor, mm.impacto, l.novo, l.diferenca]; [2, 4, 5].forEach((c) => (r.getCell(c).numFmt = "#,##0.00")); r.getCell(3).numFmt = "0.00%"; });
  if (d.observacao.trim()) res.getCell(`A${y + 2}`).value = d.observacao.trim();

  const mes = wb.addWorksheet("Por mês");
  const produtos = d.porProduto.map((p) => p.produto);
  cab(mes, 1, ["Mês", "Abastecimentos", "Litros", "Valor (R$)", "R$/L", ...produtos.map((p) => `${p} (R$)`)], [16, 14, 12, 14, 10, ...produtos.map(() => 16)]);
  d.porMes.forEach((m, i) => { const r = mes.getRow(2 + i); r.values = [mesExtenso(m.mes), m.abastecimentos, m.litros, m.valor, m.precoMedio, ...produtos.map((p) => m.porProduto[p]?.valor ?? 0)]; r.getCell(3).numFmt = "#,##0.00"; r.getCell(4).numFmt = "#,##0.00"; r.getCell(5).numFmt = "#,##0.000"; produtos.forEach((_, j) => (r.getCell(6 + j).numFmt = "#,##0.00")); });

  const pr = wb.addWorksheet("Preços quinzenais");
  cab(pr, 1, ["Mês", "1ª quinzena (R$/L)", "Litros 1ª", "2ª quinzena (R$/L)", "Litros 2ª"], [16, 18, 12, 18, 12]);
  d.hist.forEach((h, i) => { const r = pr.getRow(2 + i); r.values = [mesExtenso(h.mes), h.q1?.preco ?? null, h.q1?.litros ?? null, h.q2?.preco ?? null, h.q2?.litros ?? null]; [2, 4].forEach((c) => (r.getCell(c).numFmt = "#,##0.000")); [3, 5].forEach((c) => (r.getCell(c).numFmt = "#,##0.00")); });

  const ve = wb.addWorksheet("Por veículo");
  cab(ve, 1, ["Placa", "Abastecimentos", "Litros", "Valor (R$)", "R$/L", "Km rodados", "km/l", "R$/km"], [12, 14, 12, 14, 10, 12, 10, 10]);
  d.porVeiculo.forEach((v, i) => { const r = ve.getRow(2 + i); r.values = [v.placa, v.abastecimentos, v.litros, v.valor, v.precoMedio, v.kmRodado, v.kml, v.custoKm]; r.getCell(3).numFmt = "#,##0.00"; r.getCell(4).numFmt = "#,##0.00"; r.getCell(5).numFmt = "#,##0.000"; r.getCell(6).numFmt = "#,##0"; });

  const lista = (nome: string, xs: Atribuicao[]) => {
    const ws = wb.addWorksheet(nome, { views: [{ state: "frozen", ySplit: 1 }] });
    cab(ws, 1, ["Data", "Placa", "Contrato no lançamento", "Produto", "Combustível (texto)", "Litros", "Valor (R$)", "R$/L", "Km", "Posto", "Como foi atribuído"], [11, 10, 34, 16, 20, 10, 12, 9, 10, 28, 44]);
    [...xs].sort((a, b) => a.lanc.data.localeCompare(b.lanc.data)).forEach((a, i) => {
      const l = a.lanc; const lit = Number(l.litros) || 0; const val = Number(l.valor_total) || 0;
      const r = ws.getRow(2 + i);
      r.values = [dataBr(l.data), l.placa, l.contrato_ref ?? "", produtoPreco(l.combustivel), l.combustivel ?? "", lit, val, lit ? val / lit : null, l.km, l.posto ?? "", `${MOTIVO_LABEL[a.motivo]}${a.ambiguo ? " (cliente com mais de um contrato)" : ""}`];
      r.getCell(6).numFmt = "#,##0.00"; r.getCell(7).numFmt = "#,##0.00"; r.getCell(8).numFmt = "#,##0.000"; r.getCell(9).numFmt = "#,##0";
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + xs.length, column: 11 } };
  };
  if (nt && nt.notas.length) {
    const ws = wb.addWorksheet("Notas fiscais", { views: [{ state: "frozen", ySplit: 1 }] });
    cab(ws, 1, ["NF", "Série", "Emissão", "Vencimento", "Quinzena coberta", "Emitente", "CNPJ emitente", "Valor da NF (R$)", `${d.produto} (L)`, `${d.produto} R$/L`, "Aumento vs NF anterior", "Aumento acumulado", "No sistema (R$)", "Diferença (R$)", "Conferência", "Situação da nota", "Chave de acesso"],
      [8, 6, 11, 11, 22, 32, 20, 16, 12, 12, 14, 14, 16, 14, 30, 22, 48]);
    const evo = new Map(nt.evolucao.flatMap((e) => e.linhas.map((l) => [l.nota.chave, l] as const)));
    const conf = new Map(nt.conferencias.map((c) => [c.nota.chave, c]));
    [...nt.notas].sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero).forEach((x, i) => {
      const e = evo.get(x.chave); const c = conf.get(x.chave); const an = nt.anuladas.find((a) => a.nota.chave === x.chave);
      const r = ws.getRow(2 + i);
      r.values = [x.numero, x.serie, dataBr(x.emissao), dataBr(x.vencimento), quinzena(x), x.emitente_nome ?? "", formatarCnpj(x.emitente_cnpj), x.valor_total, e?.quantidade ?? null, e?.preco ?? null, e?.variacaoAnterior ?? null, e?.variacaoAcumulada ?? null,
        c?.sistema.lancamentos ? c.sistema.valor : null, c?.sistema.lancamentos ? c.diferenca : null, c ? `${SITUACAO[c.situacao]}${c.quinzenaQueBate ? ` (bate com ${dataBr(c.quinzenaQueBate.inicio)}–${dataBr(c.quinzenaQueBate.fim)})` : ""}` : "",
        x.estorno ? "Estorno" : an ? `Anulada pela NF ${an.estornoPor.numero}` : "Válida", x.chave];
      [8, 13, 14].forEach((k) => (r.getCell(k).numFmt = "#,##0.00")); r.getCell(9).numFmt = "#,##0.000"; r.getCell(10).numFmt = "#,##0.0000"; [11, 12].forEach((k) => (r.getCell(k).numFmt = "0.00%"));
    });
    const it = wb.addWorksheet("Itens das notas", { views: [{ state: "frozen", ySplit: 1 }] });
    cab(it, 1, ["NF", "Emissão", "Código", "Descrição", "Produto", "Unidade", "Quantidade", "Valor unitário (R$)", "Total (R$)"], [8, 11, 8, 44, 18, 8, 12, 16, 14]);
    let k = 2;
    for (const x of nt.validas) for (const item of x.itens) {
      const r = it.getRow(k++); r.values = [x.numero, dataBr(x.emissao), item.codigo, item.descricao, item.produto, item.unidade ?? "", item.quantidade, item.unitario, item.total];
      r.getCell(7).numFmt = "#,##0.000"; r.getCell(8).numFmt = "#,##0.0000"; r.getCell(9).numFmt = "#,##0.00";
    }
    const rn = nt.principal?.resumo;
    const tt = totaisNotas(nt.validas);
    const base = 4 + linhasRes.length + 2 + d.aplicacao.linhas.length + 4;
    const linhasNf: [string, number | null, string][] = [
      ["Somatório de litros das notas (L)", tt.litros, "#,##0.00"],
      ["Média do litro das notas (R$/L)", tt.precoMedio, "#,##0.000"],
      ["Valor total das notas válidas (R$)", tt.valorNotas, "#,##0.00"],
      ...(rn ? [[`Aumento do ${d.produto} pelas notas (NF ${rn.inicial.nota.numero} → NF ${rn.final.nota.numero})`, rn.aumento, "0.00%"] as [string, number, string], [`Aumento até o maior preço (NF ${rn.maior.nota.numero})`, rn.aumentoAteMaior, "0.00%"] as [string, number, string]] : []),
    ];
    linhasNf.forEach(([a, b, f], i) => { const r = res.getRow(base + i); r.getCell(1).value = a; r.getCell(2).value = b; r.getCell(2).numFmt = f; });
  }
  if (d.ordens?.length) {
    const ws = wb.addWorksheet("O.S. do contrato", { views: [{ state: "frozen", ySplit: 1 }] });
    cab(ws, 1, ["O.S.", "Abertura", "Placa", "Tipo", "Serviço", "Agendada para", "Fornecedor / oficina", "Km abertura", "Status"], [8, 11, 10, 12, 40, 13, 30, 12, 13]);
    d.ordens.forEach((o, i) => { const r = ws.getRow(2 + i); r.values = [o.numero, dataBr(o.aberta_em.slice(0, 10)), o.placa, TIPO_OS[o.tipo] ?? o.tipo, o.servico, dataBr(o.data_agendada), o.fornecedor ?? "", o.km_abertura, STATUS_OS[o.status] ?? o.status]; r.getCell(8).numFmt = "#,##0"; });
  }
  lista("Lançamentos", d.incluidos);
  if (d.excluidos.length) lista("Fora do contrato", d.excluidos);
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Repactuação de combustível" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
