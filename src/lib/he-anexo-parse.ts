/** Leitura tolerante de anexos de Hora Extra da contratada.
 *
 *  Aceita três formatos, sem configuração do usuário:
 *   1) "colunas"  — planilha com cabeçalho (competência/mês/data + pago + real/correto);
 *   2) "resumo"   — uma linha por competência com dois valores (pago e real);
 *   3) "detalhe"  — planilha analítica (um lançamento por linha/colaborador/dia),
 *                   consolidada por competência a partir da coluna monetária dominante.
 */
import { round3 } from "@/lib/round";

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** Normaliza "dez/23", "DEZ/2023", "12/2023", "2023-12", "05/12/2023" → "DEZ/2023". */
export function normCompetencia(raw: unknown): string | null {
  if (raw == null) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) return `${MESES[raw.getUTCMonth()]}/${raw.getUTCFullYear()}`;
  const s = String(raw).trim().toUpperCase().replace(/\./g, "").replace(/\s+DE\s+/g, "/");
  if (!s) return null;

  // MMM/AA · MMM/AAAA · "DEZEMBRO/2023"
  let m = /^([A-ZÇ]{3})[A-ZÇ]*[\/\-\s]?(\d{2,4})$/.exec(s);
  if (m) {
    const idx = MESES.indexOf(m[1]);
    if (idx >= 0) return `${MESES[idx]}/${year(m[2])}`;
  }
  // AAAA-MM
  m = /^(\d{4})[\/\-](\d{1,2})$/.exec(s);
  if (m) {
    const mes = +m[2];
    if (mes >= 1 && mes <= 12) return `${MESES[mes - 1]}/${+m[1]}`;
  }
  // DD/MM/AAAA (ou AAAA-MM-DD)
  m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
  if (m) {
    const mes = +m[2];
    if (mes >= 1 && mes <= 12) return `${MESES[mes - 1]}/${year(m[3])}`;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const mes = +m[2];
    if (mes >= 1 && mes <= 12) return `${MESES[mes - 1]}/${+m[1]}`;
  }
  // MM/AAAA
  m = /^(\d{1,2})[\/\-](\d{2,4})$/.exec(s);
  if (m) {
    const mes = +m[1];
    if (mes >= 1 && mes <= 12) return `${MESES[mes - 1]}/${year(m[2])}`;
  }
  return null;
}

function year(raw: string): number {
  const n = parseInt(raw, 10);
  return n < 100 ? n + 2000 : n;
}

/** Ordenação cronológica de "DEZ/2023". */
export function compSort(c: string): string {
  const [m, a] = String(c).split("/");
  return `${a}-${String(MESES.indexOf(m) + 1).padStart(2, "0")}`;
}

const MONEY_RE = /^-?\(?\s*R?\$?\s*-?\d[\d.\s]*(?:,\d+)?\)?$|^-?\(?\s*R?\$?\s*-?\d+(?:\.\d+)?\)?$/;

/** Converte "R$ 1.234,56", "(1.234,56)", "1234.56" → número (negativo entre parênteses). */
export function parseMoney(raw: unknown): number | null {
  if (typeof raw === "number") return isFinite(raw) ? raw : null;
  const s0 = String(raw ?? "").trim();
  if (!s0 || !MONEY_RE.test(s0)) return null;
  const neg = /^-|^\(/.test(s0) || /\)$/.test(s0);
  let s = s0.replace(/[R$\s()]/g, "").replace(/-/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

const hasCents = (raw: unknown) => /[,.]\d{2}\b/.test(String(raw ?? ""));
const hasCurrency = (raw: unknown) => /R\$/i.test(String(raw ?? ""));

export interface AnexoLinha {
  competencia: string;
  /** Valor pago/medido informado no anexo (null quando o anexo não traz essa coluna). */
  pago: number | null;
  /** Valor real/correto informado no anexo (null quando o anexo não traz essa coluna). */
  real: number | null;
  /** Valor principal consolidado do anexo para a competência. */
  valor: number;
  /** Quantidade de lançamentos somados na competência. */
  itens: number;
}

export interface AnexoParse {
  linhas: AnexoLinha[];
  modo: "colunas" | "resumo" | "detalhe" | "vazio";
  linhasLidas: number;
  linhasIgnoradas: number;
  avisos: string[];
}

function splitRow(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  if (line.includes(";")) return line.split(";").map((c) => c.trim());
  return line.split(/\s{2,}/).map((c) => c.trim());
}

const RE_COMP_HEAD = /compet|m[êe]s|per[íi]odo|data|refer/i;
const RE_PAGO_HEAD = /pago|medi[çc]|faturad|cobrad|lan[çc]ad/i;
const RE_REAL_HEAD = /real|correto|corrigid|devid|reprocess|revalid|esperad/i;

/** Interpreta o texto (colado ou extraído da planilha) de um anexo de HE. */
export function parseAnexoHe(text: string): AnexoParse {
  const rows = text
    .split(/\r?\n/)
    .map(splitRow)
    .filter((cells) => cells.some((c) => c !== ""));
  if (rows.length === 0) return { linhas: [], modo: "vazio", linhasLidas: 0, linhasIgnoradas: 0, avisos: [] };

  const avisos: string[] = [];

  // ---------- 1) modo colunas (cabeçalho identificável) ----------
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const head = rows[i];
    const colComp = head.findIndex((c) => RE_COMP_HEAD.test(c));
    const colReal = head.findIndex((c) => RE_REAL_HEAD.test(c));
    const colPago = head.findIndex((c, idx) => idx !== colReal && RE_PAGO_HEAD.test(c));
    if (colComp < 0 || (colPago < 0 && colReal < 0)) continue;

    const agg = new Map<string, AnexoLinha>();
    let lidas = 0;
    let ignoradas = 0;
    for (const row of rows.slice(i + 1)) {
      const comp = normCompetencia(row[colComp]) ?? findComp(row);
      const pago = colPago >= 0 ? parseMoney(row[colPago]) : null;
      const real = colReal >= 0 ? parseMoney(row[colReal]) : null;
      if (!comp || (pago == null && real == null)) {
        if (row.some((c) => c !== "")) ignoradas++;
        continue;
      }
      lidas++;
      const cur = agg.get(comp) ?? { competencia: comp, pago: null, real: null, valor: 0, itens: 0 };
      if (pago != null) cur.pago = round3((cur.pago ?? 0) + pago);
      if (real != null) cur.real = round3((cur.real ?? 0) + real);
      cur.itens++;
      agg.set(comp, cur);
    }
    if (agg.size > 0) {
      const linhas = [...agg.values()].map((l) => ({ ...l, valor: l.real ?? l.pago ?? 0 }));
      return { linhas: sortLinhas(linhas), modo: "colunas", linhasLidas: lidas, linhasIgnoradas: ignoradas, avisos };
    }
  }

  // ---------- 2/3) sem cabeçalho: varre linhas com competência + valores ----------
  type Cand = { comp: string; nums: { col: number; v: number; cents: boolean; cur: boolean }[] };
  const cands: Cand[] = [];
  let ignoradas = 0;
  for (const row of rows) {
    const comp = findComp(row);
    if (!comp) {
      ignoradas++;
      continue;
    }
    const nums: Cand["nums"] = [];
    row.forEach((cell, col) => {
      if (normCompetencia(cell) === comp) return; // não conta a própria competência
      const v = parseMoney(cell);
      if (v == null) return;
      nums.push({ col, v, cents: hasCents(cell), cur: hasCurrency(cell) });
    });
    if (nums.length === 0) {
      ignoradas++;
      continue;
    }
    cands.push({ comp, nums });
  }

  if (cands.length === 0) {
    return {
      linhas: [],
      modo: "vazio",
      linhasLidas: 0,
      linhasIgnoradas: rows.length,
      avisos: ["Nenhuma competência (mês/ano ou data) com valor foi reconhecida no anexo."],
    };
  }

  // "resumo": uma linha por competência com exatamente 2 valores → pago + real.
  const comps = new Set(cands.map((c) => c.comp));
  const resumo = comps.size === cands.length && cands.every((c) => c.nums.length === 2);
  if (resumo) {
    const linhas = cands.map((c) => ({
      competencia: c.comp,
      pago: round3(c.nums[0].v),
      real: round3(c.nums[1].v),
      valor: round3(c.nums[1].v),
      itens: 1,
    }));
    return { linhas: sortLinhas(linhas), modo: "resumo", linhasLidas: cands.length, linhasIgnoradas: ignoradas, avisos };
  }

  // "detalhe": escolhe a coluna monetária dominante (mais preenchida; empate → maior soma).
  const score = new Map<number, { count: number; sum: number; cents: number; cur: number }>();
  for (const c of cands) {
    for (const n of c.nums) {
      const s = score.get(n.col) ?? { count: 0, sum: 0, cents: 0, cur: 0 };
      s.count++;
      s.sum += Math.abs(n.v);
      if (n.cents) s.cents++;
      if (n.cur) s.cur++;
      score.set(n.col, s);
    }
  }
  const maxCount = Math.max(...[...score.values()].map((s) => s.count));
  const valueCol = [...score.entries()]
    .filter(([, s]) => s.count >= maxCount * 0.6)
    .sort((a, b) => {
      const moneyA = a[1].cents + a[1].cur;
      const moneyB = b[1].cents + b[1].cur;
      if (moneyA !== moneyB) return moneyB - moneyA;
      return b[1].sum - a[1].sum;
    })[0][0];

  const agg = new Map<string, AnexoLinha>();
  let lidas = 0;
  for (const c of cands) {
    const hit = c.nums.find((n) => n.col === valueCol);
    if (!hit) continue;
    lidas++;
    const cur = agg.get(c.comp) ?? { competencia: c.comp, pago: null, real: null, valor: 0, itens: 0 };
    cur.valor = round3(cur.valor + hit.v);
    cur.itens++;
    agg.set(c.comp, cur);
  }
  if (agg.size === 0) {
    return {
      linhas: [],
      modo: "vazio",
      linhasLidas: 0,
      linhasIgnoradas: rows.length,
      avisos: ["Valores monetários não puderam ser associados a nenhuma competência."],
    };
  }
  avisos.push(
    `Anexo analítico consolidado por competência (${lidas} lançamentos). Como não há colunas "pago/real", o total do anexo é comparado com a HE lançada e com a HE correta da QQP.`,
  );
  return { linhas: sortLinhas([...agg.values()]), modo: "detalhe", linhasLidas: lidas, linhasIgnoradas: ignoradas, avisos };
}

function findComp(row: string[]): string | null {
  for (const cell of row) {
    const c = normCompetencia(cell);
    if (c) return c;
  }
  return null;
}

const sortLinhas = (l: AnexoLinha[]) => [...l].sort((a, b) => compSort(a.competencia).localeCompare(compSort(b.competencia)));
