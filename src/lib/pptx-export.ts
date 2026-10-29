// pptxgenjs (~800kb) carregado sob demanda.
type PptxCtor = (typeof import("pptxgenjs"))["default"];
let _pptxCache: Promise<PptxCtor> | null = null;
async function loadPptx() {
  if (!_pptxCache) _pptxCache = import("pptxgenjs").then((m) => m.default);
  return _pptxCache;
}
import { formatMoney, formatPercent } from "@/lib/format";

export type ContractDeckData = {
  contract: {
    numero_contrato: string;
    contratada: string;
    cod_sap?: string;
    objeto?: string;
    data_inicio?: string;
    data_vencimento?: string;
    unidade_negocio?: string;
  };
  totals: {
    valorContratado: number;
    valorExecutado: number;
    valorGlosa: number;
    saldo: number;
    pctExec: number | null;
    medsAprovadas: number;
    medsPendentes: number;
  };
  measurements: Array<{
    competencia: string;
    valor_bruto: number;
    valor_liquido: number;
    valor_glosa: number;
    valor_glosa_sla: number;
    status: string;
  }>;
  ccBreakdown: Array<{ label: string; sublabel?: string; value: number }>;
};

// Navy Trust palette → hex p/ pptxgenjs (sem #)
const NAVY = "0F1B3D";
const PRIMARY = "1E3A5F";
const ACCENT = "3B6FA0";
const SUCCESS = "2A9D8F";
const DANGER = "C0392B";
const WARNING = "E0A030";
const MUTED = "8896A6";
const PAPER = "FFFFFF";
const SOFT = "E8EDF3";

const TITLE_FONT = "Libre Baskerville";
const BODY_FONT = "IBM Plex Sans";

export async function generateContractDeck(data: ContractDeckData): Promise<void> {
  const pptxgen = await loadPptx();
  const pptx = new pptxgen();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
  pptx.title = `Contrato ${data.contract.numero_contrato} - ${data.contract.contratada}`;
  pptx.author = "Lovable Cloud";

  // ============ Slide 1 — Capa ============
  const s1 = pptx.addSlide();
  s1.background = { color: NAVY };
  s1.addShape("rect", { x: 0, y: 6.3, w: 13.333, h: 1.2, fill: { color: PRIMARY } });

  s1.addText("Relatório Executivo de Contrato", {
    x: 0.6, y: 0.8, w: 12, h: 0.5,
    fontFace: BODY_FONT, fontSize: 16, color: ACCENT,
    bold: true, charSpacing: 4,
  });
  s1.addText(data.contract.contratada, {
    x: 0.6, y: 1.5, w: 12, h: 1.4,
    fontFace: TITLE_FONT, fontSize: 44, color: PAPER, bold: true,
  });
  s1.addText(`Contrato ${data.contract.numero_contrato}${data.contract.cod_sap ? `  ·  SAP ${data.contract.cod_sap}` : ""}`, {
    x: 0.6, y: 3.0, w: 12, h: 0.5,
    fontFace: BODY_FONT, fontSize: 18, color: SOFT,
  });
  if (data.contract.objeto) {
    s1.addText(data.contract.objeto, {
      x: 0.6, y: 3.7, w: 9, h: 1.5,
      fontFace: BODY_FONT, fontSize: 14, color: MUTED,
      italic: true,
    });
  }
  s1.addText(
    `Vigência: ${fmtBr(data.contract.data_inicio)} → ${fmtBr(data.contract.data_vencimento)}`,
    { x: 0.6, y: 6.55, w: 8, h: 0.5, fontFace: BODY_FONT, fontSize: 13, color: PAPER },
  );
  s1.addText(new Date().toLocaleDateString("pt-BR"), {
    x: 10, y: 6.55, w: 2.7, h: 0.5,
    fontFace: BODY_FONT, fontSize: 13, color: SOFT, align: "right",
  });

  // ============ Slide 2 — KPIs + Waterfall ============
  const s2 = pptx.addSlide();
  s2.background = { color: PAPER };
  slideHeader(s2, "Visão geral", `Contrato ${data.contract.numero_contrato}`);

  const kpis = [
    { label: "Contratado", value: data.totals.valorContratado, color: PRIMARY },
    { label: "Executado", value: data.totals.valorExecutado, color: SUCCESS },
    { label: "Glosas", value: data.totals.valorGlosa, color: DANGER },
    { label: "Saldo", value: data.totals.saldo, color: ACCENT },
  ];
  kpis.forEach((k, i) => {
    const x = 0.5 + i * 3.1;
    s2.addShape("rect", { x, y: 1.3, w: 2.9, h: 1.2, fill: { color: SOFT }, line: { color: SOFT } });
    s2.addShape("rect", { x, y: 1.3, w: 0.08, h: 1.2, fill: { color: k.color }, line: { color: k.color } });
    s2.addText(k.label.toUpperCase(), {
      x: x + 0.2, y: 1.4, w: 2.6, h: 0.3,
      fontFace: BODY_FONT, fontSize: 10, color: MUTED, bold: true, charSpacing: 3,
    });
    s2.addText(formatMoney(k.value), {
      x: x + 0.2, y: 1.7, w: 2.6, h: 0.7,
      fontFace: TITLE_FONT, fontSize: 20, color: NAVY, bold: true,
    });
  });

  // Waterfall chart (clustered bar simulando cascata via barras separadas)
  s2.addText("Execução do contrato", {
    x: 0.5, y: 2.8, w: 12.3, h: 0.4,
    fontFace: TITLE_FONT, fontSize: 16, color: NAVY, bold: true,
  });

  const wfData = [
    { name: "Contratado", values: [data.totals.valorContratado], color: PRIMARY },
    { name: "Executado", values: [data.totals.valorExecutado], color: SUCCESS },
    { name: "Glosas", values: [data.totals.valorGlosa], color: DANGER },
    { name: "Saldo", values: [data.totals.saldo], color: ACCENT },
  ];
  s2.addChart(pptx.ChartType.bar, [{
    name: "Valor",
    labels: wfData.map(d => d.name),
    values: wfData.map(d => d.values[0]),
  }] as any, {
    x: 0.5, y: 3.3, w: 12.3, h: 3.6,
    barDir: "col",
    chartColors: wfData.map(d => d.color),
    chartColorsOpacity: 90,
    showValue: true,
    dataLabelFontSize: 10,
    dataLabelColor: NAVY,
    dataLabelFormatCode: 'R$ #,##0',
    catAxisLabelFontSize: 11,
    catAxisLabelColor: NAVY,
    valAxisLabelFontSize: 9,
    valAxisLabelColor: MUTED,
    showLegend: false,
  });
  slideFooter(s2, 2);

  // ============ Slide 3 — Evolução mensal ============
  if (data.measurements.length > 0) {
    const s3 = pptx.addSlide();
    s3.background = { color: PAPER };
    slideHeader(s3, "Evolução mensal", "Bruto x Líquido por competência");

    const sorted = [...data.measurements].sort((a, b) => a.competencia.localeCompare(b.competencia));
    s3.addChart(pptx.ChartType.bar, [
      { name: "Bruto", labels: sorted.map(m => m.competencia), values: sorted.map(m => Number(m.valor_bruto || 0)) },
      { name: "Líquido", labels: sorted.map(m => m.competencia), values: sorted.map(m => Number(m.valor_liquido || 0)) },
    ] as any, {
      x: 0.5, y: 1.3, w: 12.3, h: 5.6,
      barDir: "col", barGrouping: "clustered",
      chartColors: [PRIMARY, ACCENT],
      showLegend: true, legendPos: "b", legendFontSize: 11,
      catAxisLabelFontSize: 10, catAxisLabelColor: NAVY,
      valAxisLabelFontSize: 9, valAxisLabelColor: MUTED,
      valAxisLabelFormatCode: 'R$ #,##0',
    });
    slideFooter(s3, 3);
  }

  // ============ Slide 4 — Rateio por CC (Mekko/Pie) ============
  if (data.ccBreakdown.length > 0) {
    const s4 = pptx.addSlide();
    s4.background = { color: PAPER };
    slideHeader(s4, "Distribuição por Centro de Custo", "Composição do valor executado");

    const sorted = [...data.ccBreakdown].sort((a, b) => b.value - a.value).slice(0, 12);
    s4.addChart(pptx.ChartType.doughnut, [{
      name: "CC",
      labels: sorted.map(s => s.label),
      values: sorted.map(s => s.value),
    }] as any, {
      x: 0.5, y: 1.3, w: 6.5, h: 5.6,
      chartColors: [PRIMARY, ACCENT, SUCCESS, WARNING, DANGER, "5A7BA0", "8FA8C9", "D4A968", "7BA67A", "B86A6A", "3D5A80", "98C1D9"],
      showLegend: false,
      showPercent: true,
      dataLabelFontSize: 9,
      holeSize: 55,
    });

    // Tabela ao lado
    const total = sorted.reduce((s, x) => s + x.value, 0);
    const tableRows = [
      [{ text: "CC", options: { bold: true, fill: { color: NAVY }, color: PAPER, fontSize: 10 } },
       { text: "Valor", options: { bold: true, fill: { color: NAVY }, color: PAPER, fontSize: 10, align: "right" as const } },
       { text: "%", options: { bold: true, fill: { color: NAVY }, color: PAPER, fontSize: 10, align: "right" as const } }],
      ...sorted.map(s => [
        { text: s.label, options: { fontSize: 9, color: NAVY } },
        { text: formatMoney(s.value, { compact: true, digits: 0 }), options: { fontSize: 9, color: NAVY, align: "right" as const, fontFace: "Consolas" } },
        { text: formatPercent((s.value / total) * 100, 1), options: { fontSize: 9, color: MUTED, align: "right" as const } },
      ]),
    ];
    s4.addTable(tableRows as any, {
      x: 7.3, y: 1.5, w: 5.5,
      colW: [3.3, 1.4, 0.8],
      fontFace: BODY_FONT,
      border: { type: "solid", color: SOFT, pt: 0.5 },
    });
    slideFooter(s4, 4);
  }

  // ============ Slide 5 — Encerramento ============
  const sN = pptx.addSlide();
  sN.background = { color: NAVY };
  sN.addText("Próximas ações", {
    x: 0.6, y: 0.8, w: 12, h: 0.6,
    fontFace: TITLE_FONT, fontSize: 32, color: PAPER, bold: true,
  });
  const actions = [
    `${data.totals.medsPendentes} medição(ões) pendente(s) de aprovação`,
    `${data.totals.medsAprovadas} medição(ões) já aprovada(s) no período`,
    data.totals.pctExec != null ? `${data.totals.pctExec.toFixed(1)}% do contrato executado` : "Sem percentual de execução disponível",
    data.totals.saldo > 0 ? `Saldo a executar: ${formatMoney(data.totals.saldo)}` : "Contrato totalmente executado",
  ];
  actions.forEach((t, i) => {
    sN.addShape("rect", { x: 0.6, y: 2 + i * 0.85, w: 0.08, h: 0.6, fill: { color: ACCENT }, line: { color: ACCENT } });
    sN.addText(t, {
      x: 0.9, y: 2 + i * 0.85, w: 11.5, h: 0.6,
      fontFace: BODY_FONT, fontSize: 16, color: PAPER, valign: "middle",
    });
  });
  sN.addText("Relatório gerado por Lovable Cloud", {
    x: 0.6, y: 7.0, w: 12, h: 0.3,
    fontFace: BODY_FONT, fontSize: 10, color: MUTED, italic: true,
  });

  const safeName = `${data.contract.numero_contrato}_${data.contract.contratada}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  await pptx.writeFile({ fileName: `relatorio_${safeName}.pptx` });
}

function slideHeader(slide: any, title: string, subtitle?: string) {
  slide.addShape("rect", { x: 0, y: 0, w: 13.333, h: 0.9, fill: { color: NAVY }, line: { color: NAVY } });
  slide.addShape("rect", { x: 0, y: 0.9, w: 13.333, h: 0.04, fill: { color: ACCENT }, line: { color: ACCENT } });
  slide.addText(title, {
    x: 0.5, y: 0.15, w: 9, h: 0.4,
    fontFace: TITLE_FONT, fontSize: 18, color: PAPER, bold: true,
  });
  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.5, y: 0.55, w: 9, h: 0.3,
      fontFace: BODY_FONT, fontSize: 11, color: SOFT,
    });
  }
  slide.addText("Lovable Cloud", {
    x: 10.5, y: 0.3, w: 2.5, h: 0.3,
    fontFace: BODY_FONT, fontSize: 10, color: ACCENT, align: "right", bold: true,
  });
}

function slideFooter(slide: any, page: number) {
  slide.addText(`${page} / 5`, {
    x: 12.2, y: 7.1, w: 0.8, h: 0.3,
    fontFace: BODY_FONT, fontSize: 9, color: MUTED, align: "right",
  });
}

function fmtBr(d?: string) {
  if (!d) return "—";
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? "—" : dt.toLocaleDateString("pt-BR");
}
