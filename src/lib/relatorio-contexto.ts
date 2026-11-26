/** Aplica o contrato de relatório em PDF (jsPDF) e Excel (ExcelJS), completando o contexto pela tela atual. */
import { NAV, itemAtivo } from "@/components/navegacao";
import { definicoesPara, fontePadrao, linhasCabecalho, linhasRodape, VERSAO_LAYOUT, fmtGeracao, type ContextoRelatorio } from "./relatorio-contrato";

let gerador: string | null = null;
export function definirGeradorRelatorio(nome: string | null) { gerador = nome; }

function rotuloDe(el: HTMLElement): string {
  const id = el.id;
  const lbl = (el.getAttribute("aria-label") || (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent) || el.closest("label")?.textContent || el.getAttribute("placeholder") || el.getAttribute("name") || "").trim();
  return lbl.replace(/\s+/g, " ").slice(0, 40);
}

/** Lê os filtros visíveis na tela (selects, datas, buscas) em texto legível; datas viram o período. */
export function filtrosDaTela(): { filtros: string[]; periodo: string | null } {
  if (typeof document === "undefined") return { filtros: [], periodo: null };
  const raiz = document.querySelector("main") ?? document.body;
  const filtros: string[] = []; const datas: string[] = [];
  raiz.querySelectorAll<HTMLElement>("select, input[type=date], input[type=month], input[type=search], input[type=text][placeholder*='Busc' i], button[role=combobox]").forEach((el) => {
    if (el.closest("[role=dialog]") || el.offsetParent === null) return;
    let valor = "";
    if (el instanceof HTMLSelectElement) { const o = el.selectedOptions[0]; if (!o || el.selectedIndex === 0 && /tod|—|selec/i.test(o.text)) return; valor = o.text; }
    else if (el instanceof HTMLInputElement) valor = el.value;
    else valor = el.textContent ?? "";
    valor = valor.trim();
    if (!valor || /^tod[oa]s?\b/i.test(valor)) return;
    const r = rotuloDe(el);
    if (el instanceof HTMLInputElement && (el.type === "date" || el.type === "month")) {
      const v = el.type === "date" ? valor.split("-").reverse().join("/") : valor.split("-").reverse().join("/");
      datas.push(r ? `${r} ${v}` : v);
    } else filtros.push(r && !valor.toLowerCase().includes(r.toLowerCase()) ? `${r}: ${valor}` : valor);
  });
  return { filtros: [...new Set(filtros)].slice(0, 12), periodo: datas.length ? datas.join(" a ") : null };
}

export function moduloAtual(): string {
  if (typeof location === "undefined") return "—";
  const a = itemAtivo(location.pathname);
  return a ? `${a.grupo.label} › ${a.item.label}` : NAV[0]?.label ?? "—";
}

/** Contexto completo: o que a chamada informa prevalece; o resto vem da tela e do usuário conectado. */
export function contextoCompleto(c: ContextoRelatorio, textos: string[] = []): Required<Omit<ContextoRelatorio, "periodo">> & { periodo: string | null } {
  const tela = filtrosDaTela();
  const modulo = c.modulo ?? moduloAtual();
  return {
    titulo: c.titulo, modulo, periodo: c.periodo ?? tela.periodo, filtros: c.filtros ?? tela.filtros,
    geradoEm: c.geradoEm ?? new Date(), usuario: c.usuario ?? gerador,
    metricas: definicoesPara([c.titulo, ...textos], c.metricas), fonte: c.fonte ?? fontePadrao(modulo),
  };
}

type Doc = {
  getNumberOfPages(): number; setPage(n: number): unknown; addPage(): unknown; setFontSize(n: number): unknown; setTextColor(...a: number[]): unknown;
  setFont(f: string, s?: string): unknown; text(t: string | string[], x: number, y: number, o?: Record<string, unknown>): unknown;
  splitTextToSize(t: string, w: number): string[];
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
};

/** PDF: faixa de contexto no topo de cada página + página final "Sobre este relatório" (cabeçalho completo, definições e fonte). */
export function aplicarContratoPdf(doc: unknown, c: ContextoRelatorio, textos: string[] = []) {
  const d = doc as Doc; const ctx = contextoCompleto(c, textos);
  const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  const n = d.getNumberOfPages();
  const faixa = `${ctx.titulo} · ${ctx.modulo} · ${ctx.periodo ?? "todo o histórico"} · gerado ${fmtGeracao(ctx.geradoEm)} por ${ctx.usuario ?? "—"} · ${VERSAO_LAYOUT}`;
  for (let p = 1; p <= n; p++) {
    d.setPage(p); d.setFont("helvetica", "normal"); d.setFontSize(6.5); d.setTextColor(120, 120, 120);
    d.text(d.splitTextToSize(faixa, W - 60)[0] ?? faixa, 30, 9);
    d.text(`Pág. ${p}/${n + 1} · contexto na última página`, W - 30, H - 6, { align: "right" });
  }
  d.addPage(); d.setPage(n + 1);
  let y = 40; const m = 40, larg = W - 2 * m;
  const bloco = (titulo: string, linhas: string[]) => {
    d.setFont("helvetica", "bold"); d.setFontSize(11); d.setTextColor(20, 20, 20); d.text(titulo, m, y); y += 16;
    d.setFont("helvetica", "normal"); d.setFontSize(9); d.setTextColor(60, 60, 60);
    for (const l of linhas) for (const s of d.splitTextToSize(l, larg)) { if (y > H - 30) { d.addPage(); y = 40; } d.text(s, m, y); y += 12; }
    y += 8;
  };
  bloco(`Sobre este relatório — ${ctx.titulo}`, linhasCabecalho(ctx));
  bloco("Como ler: estrutura", ["Resumo e indicadores no início; detalhamento linha a linha a seguir. Valores em R$ no padrão brasileiro (1.234,56); ausência de valor = \"—\", nunca zero. Datas dd/mm/aaaa, horário de Brasília."]);
  bloco("Definições das métricas e fonte", linhasRodape(ctx));
  d.setFontSize(6.5); d.setTextColor(120, 120, 120); d.text(`Pág. ${d.getNumberOfPages()}/${d.getNumberOfPages()}`, W - 30, H - 6, { align: "right" });
}

type WB = { addWorksheet(n: string): { columns: unknown; addRow(r: unknown[]): { font?: unknown }; getColumn(i: number): { width?: number } }; worksheets: { name: string }[] };
/** Excel: aba "Sobre este relatório" ao final (não altera as abas de dados). */
export function aplicarContratoExcel(wb: unknown, c: ContextoRelatorio, textos: string[] = []) {
  const w = wb as WB; if (w.worksheets.some((s) => s.name === "Sobre este relatório")) return;
  const ctx = contextoCompleto(c, textos);
  const ws = w.addWorksheet("Sobre este relatório");
  ws.getColumn(1).width = 120;
  ws.addRow([ctx.titulo]).font = { bold: true, size: 13 };
  for (const l of linhasCabecalho(ctx)) ws.addRow([l]);
  ws.addRow([]);
  ws.addRow(["Definições das métricas e fonte"]).font = { bold: true };
  for (const l of linhasRodape(ctx)) ws.addRow([l]);
  ws.addRow([]);
  ws.addRow(["Valores em R$ no padrão brasileiro; ausência de valor = \"—\"; datas dd/mm/aaaa (Brasília)."]);
}

/** Textos de cabeçalho das abas, para detectar métricas presentes. */
export function textosDoWorkbook(wb: unknown): string[] {
  const w = wb as { worksheets: { getRow(i: number): { values: unknown } }[] };
  return w.worksheets.flatMap((s) => { const v = s.getRow(1).values; return Array.isArray(v) ? v.filter((x) => typeof x === "string") as string[] : []; });
}

/** CSV: linhas de contexto antes dos dados e definições/fonte depois (colunas e linhas de dados inalteradas). */
export function envolverCsv(csv: string, titulo: string, extra: Partial<ContextoRelatorio> = {}): string {
  const primeira = csv.split(/\r?\n/, 1)[0] ?? "";
  const ctx = contextoCompleto({ ...extra, titulo }, primeira.split(/[;,]/).map((x) => x.replace(/"/g, "")));
  const q = (t0: string) => { const t = /^[=+\-@\t\r]/.test(t0) ? `'${t0}` : t0; return `"${t.replace(/"/g, '""')}"`; };
  return [q(titulo), ...linhasCabecalho(ctx).map(q), "", csv.replace(/\s+$/, ""), "", ...linhasRodape(ctx).map(q)].join("\n");
}
