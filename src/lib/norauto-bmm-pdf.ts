/**
 * Leitura do Boletim de Medição Mensal (BMM) no modelo Norauto em PDF e conferência objetiva
 * contra a medição/contrato. Módulo puro (sem DOM): o navegador extrai os textos do PDF com
 * pdf.js e o servidor reaplica as mesmas regras antes de lançar o valor.
 */

export type PdfTextItem = { page: number; x: number; y: number; s: string };
export type PdfCell = { x: number; s: string };
export type PdfLine = { page: number; y: number; cells: PdfCell[] };

export type BmmItem = {
  data: string;
  descricao: string;
  placa: string | null;
  aplicacao: string;
  quantidade: number;
  /** Quantidade escrita no PDF quando o sistema corrigiu as diárias para os dias reais do período. */
  quantidadeInformada?: number;
  valorUnitario: number;
  total: number;
};

export type NorautoBmm = {
  cliente: string;
  numeroContrato: string;
  cnpj: string;
  bmNumero: string;
  mesExecucao: string;
  periodoInicio: string | null; // ISO yyyy-mm-dd
  periodoFim: string | null;
  valorContrato: number | null;
  bmsAnteriores: number | null;
  medicaoAtual: number | null;
  totalRealizado: number | null;
  saldoRealizar: number | null;
  descricaoServico: string;
  itens: BmmItem[];
  totalQuantidade: number | null;
  totalBm: number | null;
};

export type BmmFinding = {
  severidade: "critica" | "alerta" | "info";
  tipo: string;
  mensagem: string;
  acao: string;
};

export type BmmContext = {
  numeroContrato?: string | null;
  codSap?: string | null;
  cnpj?: string | null;
  competencia?: string | null; // "OUT/2026"
  periodoInicio?: string | null;
  periodoFim?: string | null;
  /** CNPJs das filiais Norauto: no BMM o CNPJ impresso é o da Norauto (emitente), não o do cliente. */
  cnpjsNorauto?: (string | null)[] | null;
};

const LINE_TOLERANCE = 3;

/** Agrupa os textos do PDF em linhas (tolerando pequenas diferenças de altura entre colunas). */
export function groupPdfLines(items: PdfTextItem[]): PdfLine[] {
  const sorted = items
    .filter((i) => i.s && i.s.trim())
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const lines: PdfLine[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && last.page === it.page && Math.abs(last.y - it.y) <= LINE_TOLERANCE) {
      last.cells.push({ x: it.x, s: it.s.trim() });
    } else {
      lines.push({ page: it.page, y: it.y, cells: [{ x: it.x, s: it.s.trim() }] });
    }
  }
  for (const l of lines) l.cells.sort((a, b) => a.x - b.x);
  return lines;
}

const strip = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const MONEY = /^-?\s*R\$\s*-?[\d.]+,\d{2}$/;
const DATE = /\d{2}\/\d{2}\/\d{4}/;

export function parseMoney(s: string): number | null {
  const t = s.replace(/\s/g, "");
  if (!/\d/.test(t)) return null;
  const neg = t.includes("-") || /^\(.*\)$/.test(t);
  const digits = t.replace(/[^\d,.]/g, "");
  const norm = digits.includes(",") ? digits.replace(/\./g, "").replace(",", ".") : digits;
  const n = Number(norm);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

const toIso = (br: string) => {
  const [d, m, y] = br.split("/");
  return `${y}-${m}-${d}`;
};

const LABELS: Record<string, keyof NorautoBmm> = {
  "CONTRATO N": "numeroContrato",
  "VALOR DO CONTRATO": "valorContrato",
  "BM N": "bmNumero",
  CNPJ: "cnpj",
  "BM'S ANTERIORES": "bmsAnteriores",
  "BMS ANTERIORES": "bmsAnteriores",
  "MEDICAO ATUAL": "medicaoAtual",
  "MES DE EXECUCAO": "mesExecucao",
  "TOTAL REALIZADO": "totalRealizado",
  "SALDO A REALIZAR": "saldoRealizar",
  "DESCRICAO DO SERVICO": "descricaoServico",
  "RAZAO SOCIAL": "cliente", // ignorado abaixo (é a Norauto), mantido para não virar valor de outro campo
  "INICIO DO CONTRATO": "cliente",
  "TERMINO DO CONTRATO": "cliente",
};

const labelOf = (s: string): keyof NorautoBmm | null => {
  const t = strip(s).replace(/[’`´]/g, "'").replace(/[º°ª:]/g, "").replace(/\s+N[O0]?\.?$/, " N").trim();
  for (const [k, v] of Object.entries(LABELS)) if (t === k) return v;
  return null;
};

const NUMERIC_FIELDS = new Set<keyof NorautoBmm>(["valorContrato", "bmsAnteriores", "medicaoAtual", "totalRealizado", "saldoRealizar"]);

/** Interpreta o BMM Norauto. Devolve null quando o PDF não segue esse modelo. */
export function parseNorautoBmm(lines: PdfLine[]): NorautoBmm | null {
  const all = lines.map((l) => l.cells.map((c) => c.s).join(" ")).join("\n");
  if (!/BOLETIM DE MEDI/i.test(all) || !/TOTAL\s+A\s+PAGAR/i.test(strip(all))) return null;

  const bmm: NorautoBmm = {
    cliente: "", numeroContrato: "", cnpj: "", bmNumero: "", mesExecucao: "",
    periodoInicio: null, periodoFim: null, valorContrato: null, bmsAnteriores: null,
    medicaoAtual: null, totalRealizado: null, saldoRealizar: null, descricaoServico: "",
    itens: [], totalQuantidade: null, totalBm: null,
  };

  const headerIdx = lines.findIndex((l) => l.cells.some((c) => /TOTAL\s+A\s+PAGAR/.test(strip(c.s))));
  const contratoIdx = lines.findIndex((l) => l.cells.some((c) => labelOf(c.s) === "numeroContrato"));

  // Campos do cabeçalho: o valor é a célula logo à direita do rótulo, na mesma linha.
  for (let i = 0; i < Math.max(headerIdx, 0); i++) {
    const cells = lines[i].cells;
    for (let c = 0; c < cells.length; c++) {
      const field = labelOf(cells[c].s);
      if (!field) continue;
      const next = cells[c + 1];
      if (next && !labelOf(next.s)) {
        if (field !== "cliente") assign(bmm, field, next.s);
        c++;
      }
    }
  }

  // Nome do cliente: textos à direita, acima da linha "CONTRATO Nº".
  if (contratoIdx > 0) {
    const nameParts: string[] = [];
    for (let i = 0; i < contratoIdx; i++) {
      for (const c of lines[i].cells) {
        const t = strip(c.s);
        if (c.x >= 560 && !/BOLETIM|BMM|DEMONSTRATIVO/.test(t)) nameParts.push(c.s);
      }
    }
    bmm.cliente = nameParts.join(" ").replace(/\s+/g, " ").trim();
  }

  if (headerIdx < 0) return bmm;
  const header = lines[headerIdx].cells;
  const aplicX = header.find((c) => /APLICA/.test(strip(c.s)))?.x ?? null;
  const qtdX = header.find((c) => /QUANTIDADE/.test(strip(c.s)))?.x ?? null;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = lines[i].cells;
    const text = strip(cells.map((c) => c.s).join(" "));
    if (/^TOTAL DO BM/.test(text) || /TOTAL DO BM/.test(strip(cells[0]?.s ?? ""))) {
      let money = cells.filter((c) => MONEY.test(c.s.replace(/\s+/g, " ")));
      // Alguns BMMs quebram o valor do total para a linha de baixo (ex.: BMM PUR NOV/2026).
      for (let k = 1; !money.length && k <= 2 && lines[i + k]; k++) money = lines[i + k]!.cells.filter((c) => MONEY.test(c.s.replace(/\s+/g, " ")));
      const qty = cells.find((c) => /^\d+(?:[.,]\d+)?$/.test(c.s));
      bmm.totalBm = money.length ? parseMoney(money[money.length - 1].s) : null;
      bmm.totalQuantidade = qty ? parseMoney(qty.s) : null;
      break;
    }
    const periodo = text.match(/PERIODO:?\s*(\d{2}\/\d{2}\/\d{4})\s*A\s*(\d{2}\/\d{2}\/\d{4})/);
    if (periodo) {
      bmm.periodoInicio = toIso(periodo[1]);
      bmm.periodoFim = toIso(periodo[2]);
      continue;
    }
    const money = cells.filter((c) => MONEY.test(c.s.replace(/\s+/g, " ")));
    if (money.length === 0) continue;
    const total = parseMoney(money[money.length - 1].s) ?? 0;
    const unit = money.length > 1 ? parseMoney(money[money.length - 2].s) ?? 0 : 0;
    const rest = cells.filter((c) => !money.includes(c));
    const dateCell = rest.find((c) => DATE.test(c.s));
    const numericas = rest.filter((c) => c !== dateCell && /^\d+(?:[.,]\d+)?$/.test(c.s));
    // Prefere o número na coluna QUANTIDADE (o nº do item fica à esquerda e não é quantidade).
    const naColuna = qtdX == null ? [] : numericas.filter((c) => Math.abs(c.x - qtdX) <= 60).sort((a, b) => Math.abs(a.x - qtdX) - Math.abs(b.x - qtdX));
    const qtyCell = naColuna[0] ?? numericas[0];
    const aplicCell = aplicX == null ? undefined
      : rest.filter((c) => c !== dateCell && c !== qtyCell && Math.abs(c.x - aplicX) <= 50)
          .sort((a, b) => Math.abs(a.x - aplicX) - Math.abs(b.x - aplicX))[0];
    const descricao = rest
      .filter((c) => c !== dateCell && c !== qtyCell && c !== aplicCell)
      .map((c) => c.s).join(" ").replace(/\s+/g, " ").trim();
    const quantidade = qtyCell ? parseMoney(qtyCell.s) ?? 0 : 0;
    bmm.itens.push({
      data: dateCell?.s.trim() ?? "",
      descricao,
      placa: extrairPlaca(descricao),
      aplicacao: aplicCell?.s.trim() ?? "",
      quantidade,
      valorUnitario: unit || (quantidade ? round2(total / quantidade) : 0),
      total,
    });
  }
  corrigirDiarias(bmm);
  return bmm;
}

/** Dias corridos entre duas datas ISO, contando o primeiro e o último dia. */
export function diasNoPeriodo(inicio: string | null, fim: string | null): number | null {
  if (!inicio || !fim) return null;
  const d = (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000 + 1;
  return Number.isFinite(d) && d > 0 ? Math.round(d) : null;
}

/**
 * Locação mensal: o modelo do BMM costuma trazer 30 diárias mesmo em meses de 31 (ou 28/29) dias.
 * Corrige a quantidade para os dias reais do período da linha (ou do boletim) e mantém o valor
 * mensal fixo — o total da linha não muda, a diária passa a ser total ÷ dias.
 */
export function corrigirDiarias(bmm: NorautoBmm): NorautoBmm {
  for (const it of bmm.itens) {
    const datas = it.data.match(/\d{2}\/\d{2}\/\d{4}/g) ?? [];
    const dias = datas.length >= 2 ? diasNoPeriodo(toIso(datas[0]!), toIso(datas[1]!))
      : diasNoPeriodo(bmm.periodoInicio, bmm.periodoFim);
    if (!dias || dias < 28 || dias > 31) continue;
    if (it.quantidade < 28 || it.quantidade > 31 || it.quantidade === dias || it.total <= 0) continue;
    it.quantidadeInformada = it.quantidade;
    it.quantidade = dias;
    it.valorUnitario = round2(it.total / dias);
  }
  if (bmm.totalQuantidade != null && bmm.itens.some((i) => i.quantidadeInformada != null)) {
    bmm.totalQuantidade = bmm.itens.reduce((s, i) => s + i.quantidade, 0);
  }
  return bmm;
}

function assign(bmm: NorautoBmm, field: keyof NorautoBmm, raw: string) {
  const v = raw.trim();
  if (NUMERIC_FIELDS.has(field)) (bmm as Record<string, unknown>)[field] = parseMoney(v);
  else (bmm as Record<string, unknown>)[field] = v;
}

export function extrairPlaca(s: string): string | null {
  const m = strip(s).match(/\b([A-Z]{3}-?\d[A-Z0-9]\d{2})\b/);
  return m ? m[1].replace("-", "") : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
/** "38/2024", "CTR038.2024", "306.2025" → "38-2024" (números sem zeros à esquerda). */
export function chaveContrato(s?: string | null): string {
  const nums = (s ?? "").match(/\d+/g) ?? [];
  return nums.map((n) => String(Number(n))).join("-");
}

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string) => iso.split("-").reverse().join("/");

/** Conferência objetiva do BMM contra a medição e o contrato. */
export function conferirBmm(bmm: NorautoBmm, ctx: BmmContext): BmmFinding[] {
  const f: BmmFinding[] = [];
  const add = (severidade: BmmFinding["severidade"], tipo: string, mensagem: string, acao: string) =>
    f.push({ severidade, tipo, mensagem, acao });

  if (bmm.itens.length === 0) {
    add("critica", "sem_itens", "Não encontrei linhas de serviço no boletim.", "Confira se o PDF é o BMM no modelo Norauto e se não é uma imagem escaneada.");
    return f;
  }
  const soma = round2(bmm.itens.reduce((s, i) => s + i.total, 0));
  const totalBm = bmm.totalBm ?? soma;
  if (bmm.totalBm == null) add("alerta", "sem_total", "O boletim não traz a linha \"TOTAL DO BM\".", "Confirme o total antes de lançar.");
  else if (Math.abs(soma - bmm.totalBm) > 0.01) {
    add("critica", "soma_itens", `A soma das linhas (${brl(soma)}) é diferente do total do BM (${brl(bmm.totalBm)}).`, "Corrija o boletim para que as linhas somem o total.");
  }
  if (bmm.medicaoAtual != null && Math.abs(bmm.medicaoAtual - totalBm) > 0.01) {
    add("critica", "medicao_atual", `"Medição atual" (${brl(bmm.medicaoAtual)}) difere do total do BM (${brl(totalBm)}).`, "Corrija o quadro de resumo do boletim.");
  }
  if (bmm.bmsAnteriores != null && bmm.medicaoAtual != null && bmm.totalRealizado != null &&
      Math.abs(bmm.bmsAnteriores + bmm.medicaoAtual - bmm.totalRealizado) > 0.01) {
    add("alerta", "acumulado", `BMs anteriores + medição atual (${brl(bmm.bmsAnteriores + bmm.medicaoAtual)}) não fecha com o total realizado (${brl(bmm.totalRealizado)}).`, "Revise o acumulado do boletim.");
  }
  if (!bmm.valorContrato) {
    add("alerta", "valor_contrato", "O campo \"Valor do contrato\" está vazio no boletim, por isso o saldo a realizar sai negativo.", "Preencha o valor do contrato no modelo do BMM.");
  } else if (bmm.saldoRealizar != null && bmm.saldoRealizar < 0) {
    add("alerta", "saldo_negativo", `Saldo a realizar negativo (${brl(bmm.saldoRealizar)}).`, "Verifique se há aditivo de valor a registrar no contrato.");
  }

  bmm.itens.forEach((it, idx) => {
    const calc = round2(it.quantidade * it.valorUnitario);
    if (it.quantidade > 0 && it.valorUnitario > 0 && Math.abs(calc - it.total) > 1) {
      add("alerta", "linha_calculo", `Linha ${idx + 1} (${it.descricao || "sem descrição"}): ${it.quantidade} × ${brl(it.valorUnitario)} = ${brl(calc)}, mas o total é ${brl(it.total)}.`, "Confirme a quantidade ou o valor unitário da linha.");
    }
  });
  const corrigidas = bmm.itens.filter((i) => i.quantidadeInformada != null);
  if (corrigidas.length) {
    const ex = corrigidas[0];
    add("info", "dias_corrigidos", `${corrigidas.length} linha(s) vieram com ${ex.quantidadeInformada} diárias; o período tem ${ex.quantidade} dias. A quantidade foi corrigida e o valor mensal mantido (diária ${brl(ex.valorUnitario)}).`, "Ajuste o modelo do BMM para contar os dias reais do mês.");
  }
  const placas = bmm.itens.map((i) => i.placa).filter(Boolean) as string[];
  const dup = [...new Set(placas.filter((p, i) => placas.indexOf(p) !== i))];
  if (dup.length) add("alerta", "placa_duplicada", `Placa repetida no boletim: ${dup.join(", ")}.`, "Confirme se o veículo foi cobrado duas vezes no mesmo mês.");

  const ctxContratos = [ctx.numeroContrato, ctx.codSap].map(chaveContrato).filter(Boolean);
  if (bmm.numeroContrato && ctxContratos.length && !ctxContratos.includes(chaveContrato(bmm.numeroContrato))) {
    add("critica", "contrato", `O boletim é do contrato ${bmm.numeroContrato}, mas esta medição é do contrato ${ctx.numeroContrato}.`, "Abra a medição do contrato correto antes de importar.");
  }
  const ehNorauto = !!bmm.cnpj && (ctx.cnpjsNorauto ?? []).some((c) => !!c && digits(c) === digits(bmm.cnpj));
  if (bmm.cnpj && ctx.cnpj && !ehNorauto && digits(bmm.cnpj) !== digits(ctx.cnpj)) {
    add("alerta", "cnpj", `CNPJ do boletim (${bmm.cnpj}) é diferente do CNPJ do cliente cadastrado (${ctx.cnpj}).`, "Confirme o CNPJ correto e ajuste o boletim ou o cadastro do contrato.");
  }

  const mesComp = (ctx.competencia ?? "").toUpperCase().slice(0, 3);
  const mesBm = strip(bmm.mesExecucao).slice(0, 3);
  if (mesComp && mesBm && MESES.includes(mesBm) && mesBm !== mesComp) {
    add("critica", "competencia", `O boletim é de ${bmm.mesExecucao}, mas a medição é de ${ctx.competencia}.`, "Abra a medição do mês certo antes de importar.");
  }
  if (bmm.periodoInicio && bmm.periodoFim && ctx.periodoInicio && ctx.periodoFim &&
      (bmm.periodoInicio !== ctx.periodoInicio || bmm.periodoFim !== ctx.periodoFim)) {
    add("info", "periodo", `Período do boletim: ${brDate(bmm.periodoInicio)} a ${brDate(bmm.periodoFim)}; período da medição: ${brDate(ctx.periodoInicio)} a ${brDate(ctx.periodoFim)}.`, "O período da medição é mantido. Ajuste o corte do faturamento se o boletim estiver certo.");
  }
  return f;
}

export const valorDoBmm = (bmm: NorautoBmm) => round2(bmm.totalBm ?? bmm.itens.reduce((s, i) => s + i.total, 0));
