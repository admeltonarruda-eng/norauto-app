import { round3 } from "./round";

export type SupplierRow = { linha: string; qtd: number; preco: number; subtotal: number };

export const supplierNumber = (value: unknown): number => {
  if (typeof value === "number") return round3(value);
  const text = String(value ?? "").replace(/[R$\s]/g, "").replace(/\((.*)\)/, "-$1");
  const number = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text);
  return Number.isFinite(number) ? round3(number) : 0;
};

export function parseSupplierSheet(rows: unknown[][], expense = false): SupplierRow[] {
  const normalize = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  let header = -1;
  let columns = { linha: -1, qtd: -1, preco: -1, subtotal: -1, status: -1 };
  for (let index = 0; index < Math.min(rows.length, 30); index++) {
    const cells = rows[index].map(normalize);
    const linha = cells.findIndex((cell) => expense ? /^qual o tipo de cobranca$/i.test(cell) : /^(?:linha\s*(?:da\s*)?qqp|item\s*qqp|linha)$/i.test(cell));
    const qtd = cells.findIndex((cell) => /^(?:qtd\.?\s*rateada|quantidade\s*rateada|qtd|quantidade|qtd validada fiscal)$/i.test(cell));
    const preco = cells.findIndex((cell) => /preco|^vlr\s*unt$/i.test(cell));
    const status = expense ? cells.findIndex((cell) => /^status de aprovacao$/i.test(cell)) : -1;
    const subtotal = cells.findIndex((cell) => expense ? /^valor$/i.test(cell) : /^(?:subtotal|valor\s*total(?:\s*\(R\$\))?|valor|total do veiculo)$/i.test(cell));
    if (linha >= 0 && subtotal >= 0) {
      header = index;
      columns = { linha, qtd, preco, subtotal, status };
      break;
    }
  }
  if (header < 0) throw new Error("Não encontrei as colunas de linha QQP e valor no BM do fornecedor.");
  const result: SupplierRow[] = [];
  for (const row of rows.slice(header + 1)) {
    const raw = normalize(row[columns.linha]);
    const code = expense ? /^(\d+(?:[.,]\d+)?)(?:\s*-|$)/.exec(raw)?.[1] : /^\d+(?:[.,]\d+)?$/.test(raw) ? raw : undefined;
    if (!code) continue;
    // Despesas só entram quando autorizadas pelo fiscal (mesma base da medição Hydro).
    if (expense && columns.status >= 0 && !/^autorizado$/i.test(normalize(row[columns.status]))) continue;
    const subtotal = supplierNumber(row[columns.subtotal]);
    if (subtotal === 0) continue;
    const preco = expense ? 1 : columns.preco >= 0 ? supplierNumber(row[columns.preco]) : 0;
    // Diárias não são unidades mensais; a quantidade fiscal do BM é mensal.
    const qtd = expense ? subtotal : columns.qtd >= 0 ? supplierNumber(row[columns.qtd]) : preco > 0 ? round3(subtotal / preco) : 0;
    result.push({ linha: code.replace(",", "."), qtd, preco, subtotal });
  }
  return result;
}

export function supplierDifference(supplier: number, validated: number): number {
  return round3(Math.max(0, round3(supplier) - round3(validated)));
}
/** Diferença com sinal (fornecedor − Hydro); positivo = cobrado a mais. */
export function supplierSignedDifference(supplier: number, validated: number): number {
  return round3(round3(supplier) - round3(validated));
}

const supplierText = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Score column names, not repeated merged-title cells. */
export function findSupplierHeader(rows: unknown[][]): number {
  let best = -1;
  let score = 0;
  rows.slice(0, 30).forEach((row, index) => {
    const cells = new Set(row.map(supplierText).filter(Boolean));
    const known = [...cells].filter((cell) => /^(?:linha qqp|item qqp|qqp|qtd.*|quantidade.*|diarias|modelo2?|placa|cc|centro de custo|valor.*|total do veiculo|vlr unt|qual o tipo de cobranca|status de aprovacao)$/.test(cell)).length;
    const next = known * 100 + [...cells].filter((cell) => !Number.isFinite(Number(cell.replace(",", ".")))).length;
    if (cells.size >= 2 && next > score) { best = index; score = next; }
  });
  return best;
}

export type SupplierClosing = {
  services: Array<{ linha: string; quantidade: number; valor: number; valor_glosa: number }>;
  expenses: Array<{ linha: string; valor: number; cc: string; placa: string; os: string }>;
  glosa: number;
};

/** Official supplier BM has monthly fractions already; never divide these by 30 again. */
export function parseSupplierClosing(boletim: unknown[][], expenses: unknown[][]): SupplierClosing {
  const header = findSupplierHeader(boletim);
  if (header < 0) throw new Error("Cabeçalho do Boletim não encontrado.");
  const names = boletim[header].map(supplierText);
  const col = (name: string) => names.indexOf(name);
  const linha = col("linha qqp"), qtd = col("qtd validada fiscal"), price = col("vlr unt"), total = col("total do veiculo");
  if ([linha, qtd, price, total].some((c) => c < 0)) throw new Error("Boletim sem linha QQP, quantidade mensal, preço ou total do veículo.");
  const services: SupplierClosing["services"] = [];
  for (const row of boletim.slice(header + 1)) {
    // The vehicle table ends at its subtotal; summaries below it are not billable rows.
    if (row.some((v) => supplierText(v) === "subtotal")) break;
    const code = String(row[linha] ?? "").trim().replace(",", ".");
    if (!/^\d+(?:\.\d+)?$/.test(code)) continue;
    const valor = supplierNumber(row[price]);
    if (valor <= 0) continue;
    services.push({ linha: code, quantidade: supplierNumber(row[qtd]), valor, valor_glosa: round3(valor - supplierNumber(row[total])) });
  }
  const glosaRow = boletim.find((r) => r.some((v) => /^glosa veic.*reserva/.test(supplierText(v))));
  if (!glosaRow || typeof glosaRow[total] !== "number") throw new Error("Valor da glosa do fornecedor não encontrado; confira o cálculo salvo na planilha.");
  const glosa = round3(Math.abs(supplierNumber(glosaRow[total])));
  const calculated = round3(services.reduce((sum, row) => sum + row.valor_glosa, 0));
  const residual = round3(glosa - calculated);
  if (Math.abs(residual) > 0.1 || services.some((r) => r.valor_glosa < 0)) throw new Error("A glosa registrada não confere com as linhas do fornecedor.");
  const adjusted = services.find((row) => row.valor_glosa > 0) ?? services[0];
  if (adjusted) adjusted.valor_glosa = round3(adjusted.valor_glosa + residual);

  const expenseHeader = findSupplierHeader(expenses);
  if (expenseHeader < 0) throw new Error("Cabeçalho das despesas reembolsáveis não encontrado.");
  const expNames = expenses[expenseHeader].map(supplierText);
  const ec = (name: string) => expNames.indexOf(name);
  const charge = ec("qual o tipo de cobranca"), amount = ec("valor autorizado fiscal"), status = ec("status de aprovacao"), cc = ec("centro de custo");
  if ([charge, amount, status, cc].some((c) => c < 0)) throw new Error("Despesas sem cobrança, valor autorizado, aprovação ou Centro de Custo.");
  const expenseRows: SupplierClosing["expenses"] = [];
  for (const row of expenses.slice(expenseHeader + 1)) {
    if (supplierText(row[status]) !== "autorizado") continue;
    const code = /^(\d+(?:[.,]\d+)?)(?:\s*-|$)/.exec(String(row[charge] ?? "").trim())?.[1];
    const valor = supplierNumber(row[amount]);
    if (!code || valor <= 0) continue;
    const center = String(row[cc] ?? "").trim();
    if (!center) throw new Error("Despesa autorizada sem Centro de Custo.");
    expenseRows.push({ linha: code.replace(",", "."), valor, cc: center, placa: String(row[ec("placa")] ?? ""), os: String(row[ec("os")] ?? "") });
  }
  return { services, expenses: expenseRows, glosa };
}
