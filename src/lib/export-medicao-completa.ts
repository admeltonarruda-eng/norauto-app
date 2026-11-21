/**
 * Exportação da medição completa (fechada/validada) em Excel, no padrão da
 * planilha oficial do cliente:
 *   Aba 01 — Contrato (dados cadastrais + histórico mensal + linhas QQP)
 *   Aba 02 — Resumo do Boletim de Medição (por linha QQP, com acumulados)
 *   Aba 03 — Rateio <competência> (base: linha QQP × centro de custo)
 *
 * A aba de Rateio é a base: a soma por linha QQP alimenta a coluna
 * "Medição do mês" da aba 02, e o total do mês alimenta o histórico da aba 01.
 * Por isso a aba 02 e o histórico da aba 01 usam FÓRMULAS Excel apontando
 * para a aba de Rateio — a planilha continua recalculável.
 */
import { supabase } from "@/integrations/supabase/client";
import { compareQqp } from "@/lib/compare-qqp";
import { round3 } from "@/lib/round";

type ExcelJsNs = typeof import("exceljs");
let _xlsx: Promise<ExcelJsNs> | null = null;
const loadExcel = () => (_xlsx ??= import("exceljs"));

const FONT = "Arial";
const MONEY = '#,##0.00;[Red](#,##0.00);"-"';
const QTY = "#,##0.000";
const PCT = "0.0%";

/** Nome de gestor/fiscal/analista vindo da junção com profiles (o tipo gerado não resolve essa junção). */
const nomePessoa = (p: unknown) => (p as { full_name?: string | null } | null | undefined)?.full_name;
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString("pt-BR") : "—");

export type MedicaoCompletaResult = { filename: string; rows: number; sheets: string[] };

export async function exportMedicaoCompletaExcel(measurementId: string): Promise<MedicaoCompletaResult> {
  // ===== 1. Coleta de dados =====
  const { data: meas, error: eM } = await supabase
    .from("measurements")
    .select(
      "id, contract_id, competencia, periodo_inicio, periodo_fim, status, valor_bruto, valor_glosa, valor_glosa_sla, valor_liquido, observacoes, contract:contract_id(cod_sap, numero_contrato, contratada, cnpj, objeto, unidade_negocio, data_inicio, data_vencimento, status, gestor:gestor_id(full_name), fiscal:fiscal_id(full_name), analista:analista_id(full_name))",
    )
    .eq("id", measurementId)
    .single();
  if (eM || !meas) throw new Error(eM?.message ?? "Medição não encontrada");

  const contractId = meas.contract_id;
  const contract: Partial<NonNullable<typeof meas.contract>> = meas.contract ?? {};

  const [qqpRes, allocRes, historyRes, expRes, slaRes] = await Promise.all([
    supabase
      .from("qqp_items")
      .select("id, linha, descricao, unidade, quantidade_contratada, quantidade_aditivo, preco_unitario, preco_unitario_aditivo, conta_contabil, tipo")
      .eq("contract_id", contractId),
    supabase
      .from("allocations")
      .select("qqp_item_id, cost_center_codigo, cost_center_descricao, quantidade, quantidade_pos_glosa, preco_unitario, subtotal, conta_contabil, observacoes, validado")
      .eq("measurement_id", measurementId),
    supabase
      .from("measurements")
      .select("id, competencia, periodo_inicio, periodo_fim, status, valor_bruto, valor_glosa, valor_glosa_sla, valor_liquido")
      .eq("contract_id", contractId)
      .order("periodo_inicio", { ascending: true }),
    supabase
      .from("expense_records")
      .select("cost_center_codigo, item_qqp, descricao, motivo, valor")
      .eq("measurement_id", measurementId),
    supabase
      .from("sla_evaluations")
      .select("score_total, percentual_glosa, classificacao")
      .eq("measurement_id", measurementId)
      .maybeSingle(),
  ]);

  const qqp = qqpRes.data ?? [];
  const allocs = allocRes.data ?? [];
  const history = historyRes.data ?? [];
  const expenses = expRes.data ?? [];
  const sla = slaRes.data ?? null;

  // Itens do fornecedor de TODAS as medições do contrato (para acumulados).
  const allIds = history.map((h) => h.id);
  const { data: allItemsRaw } = allIds.length
    ? await supabase
        .from("measurement_items")
        .select("measurement_id, qqp_item_id, quantidade, quantidade_glosa, valor, valor_glosa")
        .in("measurement_id", allIds)
    : { data: null };
  const allItems = allItemsRaw ?? [];

  const qqpById = new Map(qqp.map((q) => [q.id, q]));
  const idx = history.findIndex((h) => h.id === measurementId);
  const anterioresIds = new Set(history.slice(0, Math.max(0, idx)).map((h) => h.id));

  // ===== 2. Aba 03 — Rateio (base) =====
  type RateioRow = {
    linha: string;
    item_contrato: string;
    descricao: string;
    unidade: string;
    cc: string;
    cc_desc: string;
    conta: string;
    qtd: number;
    qtd_pos_glosa: number;
    preco: number;
    subtotal: number;
    validado: boolean;
    obs: string;
  };

  const rateio: RateioRow[] = allocs.map((a) => {
    const q = a.qqp_item_id ? qqpById.get(a.qqp_item_id) : null;
    const linha = String(q?.linha ?? "—");
    return {
      linha,
      item_contrato: linha.split(/[.\-]/)[0] ?? linha,
      descricao: String(q?.descricao ?? a.observacoes ?? ""),
      unidade: String(q?.unidade ?? ""),
      cc: String(a.cost_center_codigo ?? ""),
      cc_desc: String(a.cost_center_descricao ?? ""),
      conta: String(a.conta_contabil ?? q?.conta_contabil ?? ""),
      qtd: round3(Number(a.quantidade ?? 0)),
      qtd_pos_glosa: round3(Number(a.quantidade_pos_glosa ?? a.quantidade ?? 0)),
      preco: Number(a.preco_unitario ?? 0),
      subtotal: round3(Number(a.subtotal ?? 0)),
      validado: !!a.validado,
      obs: String(a.observacoes ?? ""),
    };
  });

  // Despesas reembolsáveis entram no rateio como linhas próprias.
  for (const e of expenses) {
    const valor = round3(Number(e.valor ?? 0));
    if (!valor) continue;
    rateio.push({
      linha: String(e.item_qqp ?? "DESPESA"),
      item_contrato: "DESPESA",
      descricao: String(e.descricao ?? e.motivo ?? "Despesa reembolsável"),
      unidade: "VB",
      cc: String(e.cost_center_codigo ?? ""),
      cc_desc: "",
      conta: "",
      qtd: 1,
      qtd_pos_glosa: 1,
      preco: valor,
      subtotal: valor,
      validado: true,
      obs: String(e.motivo ?? ""),
    });
  }

  rateio.sort((a, b) => compareQqp(a.linha, b.linha) || a.cc.localeCompare(b.cc));

  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Norauto Gestão";
  wb.created = new Date();

  const comp = String(meas.competencia ?? "").replace(/[\\/*?:[\]]/g, "-");
  const rateioName = `Rateio ${comp}`.slice(0, 31);

  const wsC = wb.addWorksheet("Contrato", { views: [{ state: "frozen", ySplit: 1 }] });
  const wsB = wb.addWorksheet("Boletim de medição", { views: [{ state: "frozen", ySplit: 6 }] });
  const wsR = wb.addWorksheet(rateioName, { views: [{ state: "frozen", ySplit: 9 }] });

  // ---- Aba 03: Rateio ----
  const numeroContrato = String(contract.numero_contrato ?? "");
  wsR.columns = [
    { width: 3 }, { key: "contrato", width: 16 }, { key: "item", width: 18 },
    { key: "cc", width: 22 }, { key: "linha", width: 12 }, { key: "qtd", width: 14 },
    { key: "qtd_pos", width: 20 }, { key: "conta", width: 16 }, { key: "preco", width: 15 },
    { key: "subtotal", width: 16 }, { key: "cc_desc", width: 36 }, { key: "validado", width: 16 },
    { key: "obs", width: 42 }, { width: 3 },
  ];
  wsR.mergeCells("D4:H4");
  wsR.getCell("D4").value = "REF 28.008 - Boletim de Medição";
  wsR.getCell("K4").value = "DATA IMPRESSÃO:";
  wsR.getCell("L4").value = new Date();
  wsR.getCell("L4").numFmt = "dd/mm/yyyy";
  wsR.getCell("K5").value = "GERÊNCIA:";
  wsR.getCell("L5").value = String(contract.unidade_negocio ?? "—");
  wsR.mergeCells("D6:H6");
  wsR.getCell("D6").value = "Mineração Paragominas";
  wsR.getCell("K6").value = "MEDIÇÃO Nº:";
  wsR.getCell("L6").value = String(meas.competencia ?? "—");
  wsR.getCell("B7").value = "Contrato N.º";
  wsR.getCell("D7").value = "Cliente";
  wsR.getCell("K7").value = "PERÍODO MEDIÇÃO:";
  wsR.getCell("L7").value = dt(meas.periodo_inicio);
  wsR.getCell("M7").value = "À";
  wsR.getCell("N7").value = dt(meas.periodo_fim);
  wsR.getCell("B8").value = numeroContrato;
  wsR.getCell("D8").value = String(contract.contratada ?? "—");
  wsR.getCell("K8").value = "ANALISTA CGC";
  wsR.getCell("L8").value = String(nomePessoa(contract.analista) ?? "—");
  const rateioHeaders = [
    "Contrato", "Nº do Item do Contrato", "Apropriação CC / PROJ / OI", "Linha QQP",
    "Qtd. Rateada", "Qtd. após Glosa (SLA)", "Conta Contábil", "Preço Unit.", "Subtotal",
    "Descrição do Centro de Custo", "Validação do CC", "Observações",
  ];
  rateioHeaders.forEach((header, index) => (wsR.getRow(9).getCell(index + 2).value = header));
  wsR.getRow(9).font = { name: FONT, bold: true, color: { argb: "FFFFFFFF" } };
  wsR.getRow(9).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  wsR.getRow(9).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF464646" } };
  });
  rateio.forEach((r) => {
    const row = wsR.addRow({
      contrato: numeroContrato,
      item: r.item_contrato,
      cc: r.cc,
      linha: r.linha,
      descricao: r.descricao,
      unidade: r.unidade,
      qtd: r.qtd,
      qtd_pos: r.qtd_pos_glosa,
      conta: r.conta,
      preco: r.preco,
      subtotal: r.subtotal,
      cc_desc: r.cc_desc,
      validado: r.validado ? "Sim" : "Não",
      obs: r.obs,
    });
    row.getCell("qtd").numFmt = QTY;
    row.getCell("qtd_pos").numFmt = QTY;
    row.getCell("preco").numFmt = MONEY;
    row.getCell("subtotal").numFmt = MONEY;
    const v = row.getCell("validado");
    v.alignment = { horizontal: "center" };
    v.font = { name: FONT, bold: true, color: { argb: r.validado ? "FF006100" : "FF9C0006" } };
    v.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r.validado ? "FFC6EFCE" : "FFFFC7CE" } };
  });
  const rFirst = 10;
  const rLast = rateio.length + 9;
  const totalRow = wsR.addRow({ cc_desc: "TOTAL GERAL" });
  totalRow.font = { name: FONT, bold: true };
  if (rateio.length) {
    totalRow.getCell("subtotal").value = { formula: `SUM(J${rFirst}:J${rLast})` };
  } else {
    totalRow.getCell("subtotal").value = 0;
  }
  totalRow.getCell("subtotal").numFmt = MONEY;
  totalRow.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCDDCEB" } };
  });
  wsR.autoFilter = { from: "B9", to: "M9" };

  // ---- Aba 02: Resumo do Boletim (uma linha por item QQP) ----
  const itensMes = allItems.filter((i) => i.measurement_id === measurementId);
  const somaMes = new Map<string, { qtd: number; valor: number; glosa: number }>();
  itensMes.forEach((i) => {
    const cur = somaMes.get(i.qqp_item_id) ?? { qtd: 0, valor: 0, glosa: 0 };
    cur.qtd = round3(cur.qtd + Number(i.quantidade ?? 0));
    cur.valor = round3(cur.valor + Number(i.valor ?? 0));
    cur.glosa = round3(cur.glosa + Number(i.valor_glosa ?? 0));
    somaMes.set(i.qqp_item_id, cur);
  });
  const somaAnterior = new Map<string, { qtd: number; valor: number }>();
  allItems
    .filter((i) => anterioresIds.has(i.measurement_id))
    .forEach((i) => {
      const cur = somaAnterior.get(i.qqp_item_id) ?? { qtd: 0, valor: 0 };
      cur.qtd = round3(cur.qtd + Number(i.quantidade ?? 0));
      cur.valor = round3(cur.valor + Number(i.valor ?? 0));
      somaAnterior.set(i.qqp_item_id, cur);
    });

  wsB.mergeCells("A1:L1");
  wsB.getCell("A1").value = "RESUMO DO BOLETIM DE MEDIÇÃO";
  wsB.getCell("A1").font = { name: FONT, bold: true, size: 14 };
  wsB.getCell("A1").alignment = { horizontal: "center" };
  const headInfo: [string, string][] = [
    ["Contrato:", `${numeroContrato}  ·  SAP ${contract.cod_sap ?? "—"}`],
    ["Cliente:", String(contract.contratada ?? "—")],
    ["Competência:", `${meas.competencia ?? "—"}  (${dt(meas.periodo_inicio)} a ${dt(meas.periodo_fim)})`],
    ["Status / SLA:", `${meas.status ?? "—"}${sla ? `  ·  SLA ${Number(sla.score_total ?? 0).toFixed(1)} — glosa ${Number(sla.percentual_glosa ?? 0).toFixed(1)}%` : ""}`],
  ];
  headInfo.forEach(([k, v], i) => {
    const r = wsB.getRow(2 + i);
    r.getCell(1).value = k;
    r.getCell(1).font = { name: FONT, bold: true };
    r.getCell(2).value = v;
  });

  const bHeaderRowIdx = 6;
  const bHeader = [
    "Linha QQP", "Descrição", "Unid.", "Qtd. Contrato", "Preço Unit.", "Valor Contrato",
    "Acum. Anterior (R$)", "Qtd. do Mês", "Medição do Mês (R$)", "Glosa (R$)",
    "Medição após Glosa (R$)", "Acumulado Total (R$)",
  ];
  const hb = wsB.getRow(bHeaderRowIdx);
  bHeader.forEach((h, i) => (hb.getCell(i + 1).value = h));
  hb.font = { name: FONT, bold: true, color: { argb: "FFFFFFFF" } };
  hb.alignment = { horizontal: "center", wrapText: true };
  hb.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF464646" } }));
  wsB.columns = [
    { width: 12 }, { width: 46 }, { width: 8 }, { width: 14 }, { width: 14 }, { width: 16 },
    { width: 18 }, { width: 14 }, { width: 18 }, { width: 14 }, { width: 20 }, { width: 18 },
  ];

  const qqpOrdenado = [...qqp].sort((a, b) => compareQqp(String(a.linha), String(b.linha)));
  let rIdx = bHeaderRowIdx;
  qqpOrdenado.forEach((q) => {
    const mes = somaMes.get(q.id) ?? { qtd: 0, valor: 0, glosa: 0 };
    const ant = somaAnterior.get(q.id) ?? { qtd: 0, valor: 0 };
    // Só exporta itens com movimento no mês, acumulado anterior ou rateio.
    const temRateio = rateio.some((r) => r.linha === String(q.linha));
    if (!mes.qtd && !mes.valor && !ant.valor && !temRateio) return;
    rIdx += 1;
    const row = wsB.getRow(rIdx);
    const qtdContrato = round3(Number(q.quantidade_contratada ?? 0) + Number(q.quantidade_aditivo ?? 0));
    const preco = Number(q.preco_unitario_aditivo ?? q.preco_unitario ?? 0);
    row.getCell(1).value = String(q.linha);
    row.getCell(2).value = String(q.descricao ?? "");
    row.getCell(3).value = String(q.unidade ?? "");
    row.getCell(4).value = qtdContrato;
    row.getCell(5).value = preco;
    row.getCell(6).value = { formula: `D${rIdx}*E${rIdx}` };
    row.getCell(7).value = ant.valor;
    row.getCell(8).value = mes.qtd;
    // Medição do mês vem do RATEIO (base) — fórmula viva.
    row.getCell(9).value = rateio.length
      ? ({ formula: `SUMIF('${rateioName}'!E${rFirst}:E${rLast},A${rIdx},'${rateioName}'!J${rFirst}:J${rLast})` })
      : 0;
    row.getCell(10).value = mes.glosa;
    row.getCell(11).value = { formula: `I${rIdx}-J${rIdx}` };
    row.getCell(12).value = { formula: `G${rIdx}+K${rIdx}` };
    [4, 8].forEach((c) => (row.getCell(c).numFmt = QTY));
    [5, 6, 7, 9, 10, 11, 12].forEach((c) => (row.getCell(c).numFmt = MONEY));
  });

  const bFirst = bHeaderRowIdx + 1;
  const bLast = rIdx;
  const bTotal = wsB.getRow(rIdx + 1);
  bTotal.getCell(2).value = "TOTAL DA MEDIÇÃO";
  bTotal.font = { name: FONT, bold: true };
  if (bLast >= bFirst) {
    [7, 9, 10, 11, 12].forEach((c) => {
      const col = String.fromCharCode(64 + c);
      bTotal.getCell(c).value = { formula: `SUM(${col}${bFirst}:${col}${bLast})` };
      bTotal.getCell(c).numFmt = MONEY;
    });
  }
  bTotal.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCDDCEB" } }));

  // ---- Aba 01: Contrato ----
  wsC.columns = [
    { width: 26 }, { width: 42 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 16 },
  ];
  wsC.mergeCells("A1:G1");
  wsC.getCell("A1").value = "DADOS DO CONTRATO";
  wsC.getCell("A1").font = { name: FONT, bold: true, size: 14 };
  wsC.getCell("A1").alignment = { horizontal: "center" };

  const info: [string, string][] = [
    ["Código SAP", String(contract.cod_sap ?? "—")],
    ["Nº do Contrato", numeroContrato || "—"],
    ["Cliente", String(contract.contratada ?? "—")],
    ["CNPJ", String(contract.cnpj ?? "—")],
    ["Objeto", String(contract.objeto ?? "—")],
    ["Unidade / Gerência", String(contract.unidade_negocio ?? "—")],
    ["Vigência", `${dt(contract.data_inicio)} a ${dt(contract.data_vencimento)}`],
    ["Gestor", String(nomePessoa(contract.gestor) ?? "—")],
    ["Fiscal", String(nomePessoa(contract.fiscal) ?? "—")],
    ["Analista", String(nomePessoa(contract.analista) ?? "—")],
    ["Situação do contrato", String(contract.status ?? "—")],
    ["Medição exportada", `${meas.competencia ?? "—"} · ${meas.status ?? "—"}`],
    ["Data de emissão", new Date().toLocaleString("pt-BR")],
  ];
  let ci = 2;
  info.forEach(([k, v]) => {
    const r = wsC.getRow(ci++);
    r.getCell(1).value = k;
    r.getCell(1).font = { name: FONT, bold: true };
    r.getCell(2).value = v;
  });

  ci += 1;
  const hHeadIdx = ci;
  const hHead = ["Competência", "Período", "Status", "Valor Bruto", "Glosa Itens", "Glosa SLA", "Valor Líquido"];
  const hr = wsC.getRow(hHeadIdx);
  hHead.forEach((h, i) => (hr.getCell(i + 1).value = h));
  hr.font = { name: FONT, bold: true, color: { argb: "FFFFFFFF" } };
  hr.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF464646" } }));

  history.forEach((h, i) => {
    const row = wsC.getRow(hHeadIdx + 1 + i);
    row.getCell(1).value = String(h.competencia ?? "—");
    row.getCell(2).value = `${dt(h.periodo_inicio)} a ${dt(h.periodo_fim)}`;
    row.getCell(3).value = String(h.status ?? "—");
    // A medição exportada puxa o total direto do Rateio (base).
    if (h.id === measurementId && rateio.length) {
      row.getCell(4).value = { formula: `SUM('${rateioName}'!J${rFirst}:J${rLast})` };
    } else {
      row.getCell(4).value = Number(h.valor_bruto ?? 0);
    }
    row.getCell(5).value = Number(h.valor_glosa ?? 0);
    row.getCell(6).value = Number(h.valor_glosa_sla ?? 0);
    row.getCell(7).value = { formula: `D${hHeadIdx + 1 + i}-E${hHeadIdx + 1 + i}-F${hHeadIdx + 1 + i}` };
    [4, 5, 6, 7].forEach((c) => (row.getCell(c).numFmt = MONEY));
    if (h.id === measurementId) row.font = { name: FONT, bold: true };
  });

  const hFirst = hHeadIdx + 1;
  const hLast = hHeadIdx + history.length;
  const hTotal = wsC.getRow(hLast + 1);
  hTotal.getCell(1).value = "TOTAL EXECUTADO";
  hTotal.font = { name: FONT, bold: true };
  if (history.length) {
    ["D", "E", "F", "G"].forEach((col, i) => {
      const cell = hTotal.getCell(4 + i);
      cell.value = { formula: `SUM(${col}${hFirst}:${col}${hLast})` };
      cell.numFmt = MONEY;
    });
  }
  hTotal.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCDDCEB" } }));

  // Avanço financeiro vs valor contratado (linhas QQP)
  const valorContratado = qqp.reduce(
    (s, q) =>
      s +
      round3(Number(q.quantidade_contratada ?? 0) + Number(q.quantidade_aditivo ?? 0)) *
        Number(q.preco_unitario_aditivo ?? q.preco_unitario ?? 0),
    0,
  );
  const avIdx = hLast + 3;
  const av = wsC.getRow(avIdx);
  av.getCell(1).value = "Valor contratado (QQP)";
  av.getCell(1).font = { name: FONT, bold: true };
  av.getCell(2).value = round3(valorContratado);
  av.getCell(2).numFmt = MONEY;
  const av2 = wsC.getRow(avIdx + 1);
  av2.getCell(1).value = "Avanço financeiro";
  av2.getCell(1).font = { name: FONT, bold: true };
  av2.getCell(2).value = valorContratado
    ? ({ formula: `G${hLast + 1}/B${avIdx}` })
    : 0;
  av2.getCell(2).numFmt = PCT;

  // Fonte padrão em tudo
  [wsC, wsB, wsR].forEach((ws) => {
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        cell.font = { name: FONT, ...(cell.font ?? {}) };
      });
    });
  });

  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Medição completa" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  const filename = `BM-${numeroContrato || "contrato"}-${comp || "medicao"}.xlsx`;
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, rows: rateio.length, sheets: ["Contrato", "Boletim de medição", rateioName] };
}
