/** Regras de lançamento de Hora Extra (HE) — contrato Araujo Abreu / MPSA.
 *  Centralizadas aqui para serem compartilhadas pela importação (cliente) e
 *  pela auditoria retroativa (server function). */

const easterDate = (year: number) => {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
};

const fmtISO = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

const brHolidaysCache = new Map<number, Set<string>>();

/** Feriados nacionais brasileiros (fixos + móveis) de um ano. */
export const brHolidays = (year: number): Set<string> => {
  const cached = brHolidaysCache.get(year);
  if (cached) return cached;
  const set = new Set<string>([
    `${year}-01-01`, `${year}-04-21`, `${year}-05-01`, `${year}-09-07`,
    `${year}-10-12`, `${year}-11-02`, `${year}-11-15`, `${year}-11-20`, `${year}-12-25`,
  ]);
  const e = easterDate(year);
  const offset = (n: number) => { const d = new Date(e); d.setUTCDate(d.getUTCDate() + n); return fmtISO(d); };
  set.add(offset(-48)); // segunda de carnaval
  set.add(offset(-47)); // terça de carnaval
  set.add(offset(-2));  // sexta-feira santa
  set.add(offset(60));  // corpus christi
  brHolidaysCache.set(year, set);
  return set;
};

/** Domingo ou feriado nacional → HE 100%. Demais dias (inclusive sábado) → HE 50%. */
export const isSundayOrHoliday = (iso: string | null): boolean => {
  if (!iso) return false;
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d.getTime())) return false;
  if (d.getUTCDay() === 0) return true;
  return brHolidays(d.getUTCFullYear()).has(iso);
};

/** Percentual esperado conforme o tipo do dia. */
export const expectedHePct = (iso: string | null): 50 | 100 => (isSundayOrHoliday(iso) ? 100 : 50);

/** Rótulo do tipo do dia, para relatórios. */
export const diaTipoLabel = (iso: string | null): string => {
  if (!iso) return "?";
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d.getTime())) return "?";
  if (d.getUTCDay() === 0) return "Domingo";
  if (brHolidays(d.getUTCFullYear()).has(iso)) return "Feriado";
  return d.getUTCDay() === 6 ? "Sábado" : "Dia útil";
};

/** Percentual da HE declarado na descrição da linha QQP. */
export const extractHePct = (desc: string): 50 | 100 | null => {
  const s = (desc || "").replace(/\s+/g, "").toUpperCase();
  if (/HE100|HORAEXTRA100/.test(s)) return 100;
  if (/HE50|HORAEXTRA50/.test(s)) return 50;
  return null;
};

/** Chave do cargo, ignorando o percentual — usada para pareaar HE 50% x HE 100%. */
export const cargoKey = (desc: string) =>
  (desc || "")
    .toUpperCase()
    .replace(/(?:HE|HORA\s*EXTRA)\s*100\s*%?/g, "")
    .replace(/(?:HE|HORA\s*EXTRA)\s*50\s*%?/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

/** Tolerância monetária por arredondamento: 1 centavo por unidade, piso R$ 0,05. */
export const heTolerancia = (qtd: number) => Math.max(0.05, Math.abs(qtd) * 0.01);
