/** Comparação de indicadores (browser-safe): janela anterior de mesma duração e variação. Nunca inventa referência. */
const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const mes = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

/** Meses aaaa-mm: janela imediatamente anterior com o mesmo número de meses. */
export function janelaAnterior(de: string, ate: string): { de: string; ate: string } | null {
  if (!/^\d{4}-\d{2}$/.test(de) || !/^\d{4}-\d{2}$/.test(ate) || idx(ate) < idx(de)) return null;
  const n = idx(ate) - idx(de) + 1;
  return { de: mes(idx(de) - n), ate: mes(idx(de) - 1) };
}

/** Variação absoluta; null quando não há base (anterior ausente). */
export const variacao = (atual: number | null | undefined, anterior: number | null | undefined) =>
  atual == null || anterior == null || !Number.isFinite(atual) || !Number.isFinite(anterior) ? null : atual - anterior;

const dia = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Datas aaaa-mm-dd: janela imediatamente anterior com o mesmo número de dias. */
export function janelaAnteriorDias(de: string, ate: string): { de: string; ate: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) return null;
  const n = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000) + 1;
  return { de: dia(de, -n), ate: dia(de, -1) };
}

/** Mesmo período do ano anterior (1º/jan até a mesma data). */
export function mesmoPeriodoAnoAnterior(hoje: string): { de: string; ate: string } {
  const a = Number(hoje.slice(0, 4)) - 1;
  const md = hoje.slice(5) === "02-29" ? "02-28" : hoje.slice(5);
  return { de: `${a}-01-01`, ate: `${a}-${md}` };
}

/** Há base só quando os dados começam no início da janela anterior ou antes dele. */
export const cobre = (primeiraData: string | undefined, janela: { de: string } | null) => !!janela && !!primeiraData && primeiraData <= janela.de;
