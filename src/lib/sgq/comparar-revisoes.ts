// Comparação de conteúdo e datas entre duas revisões do mesmo documento. Só leitura: não altera versões.
import type { FonteReconhecimento } from './reconhecimento';

export type LinhaDiff = { tipo: 'igual' | 'removida' | 'incluida'; texto: string };
const limpa = (t: string) => t.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Diferença por linha (LCS). Linhas iguais com espaços diferentes contam como iguais. */
export function diferencaTexto(antes: string, depois: string, maxLinhas = 1500): LinhaDiff[] {
  const a = limpa(antes).slice(0, maxLinhas), b = limpa(depois).slice(0, maxLinhas);
  const n = a.length, m = b.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const out: LinhaDiff[] = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ tipo: 'igual', texto: a[i]! }); i++; j++; }
    else if (t[i + 1]![j]! >= t[i]![j + 1]!) out.push({ tipo: 'removida', texto: a[i++]! });
    else out.push({ tipo: 'incluida', texto: b[j++]! });
  }
  while (i < n) out.push({ tipo: 'removida', texto: a[i++]! });
  while (j < m) out.push({ tipo: 'incluida', texto: b[j++]! });
  return out;
}

export const CAMPOS_DATA = ['Última revisão', 'Emissão', 'Vigência declarada'] as const;
export type ComparacaoData = { campo: string; antes: string | null; depois: string | null; situacao: 'igual' | 'alterada' | 'incluida' | 'removida' | 'ausente' };

/** Compara as datas escritas nos dois PDFs (revisão, emissão, vigência). */
export function compararDatas(antes: Pick<FonteReconhecimento, 'campo' | 'valor'>[], depois: Pick<FonteReconhecimento, 'campo' | 'valor'>[]): ComparacaoData[] {
  return CAMPOS_DATA.map((campo) => {
    const a = antes.find((f) => f.campo === campo)?.valor ?? null, d = depois.find((f) => f.campo === campo)?.valor ?? null;
    const situacao = !a && !d ? 'ausente' : !a ? 'incluida' : !d ? 'removida' : a.replace(/\D/g, '') === d.replace(/\D/g, '') ? 'igual' : 'alterada';
    return { campo, antes: a, depois: d, situacao };
  });
}

export type EtapaLinhaTempo = { de: string; para: string; incluidas: LinhaDiff[]; removidas: LinhaDiff[]; datas: ComparacaoData[] };
/** Linha do tempo: compara cada revisão com a anterior, na ordem recebida. */
export function linhaDoTempo(leituras: { id: string; texto: string; fontes: Pick<FonteReconhecimento, 'campo' | 'valor'>[] }[]): EtapaLinhaTempo[] {
  const out: EtapaLinhaTempo[] = [];
  for (let i = 1; i < leituras.length; i++) {
    const a = leituras[i - 1]!, b = leituras[i]!, d = diferencaTexto(a.texto, b.texto);
    out.push({ de: a.id, para: b.id, incluidas: d.filter((l) => l.tipo === 'incluida'), removidas: d.filter((l) => l.tipo === 'removida'), datas: compararDatas(a.fontes, b.fontes).filter((x) => x.situacao !== 'igual' && x.situacao !== 'ausente') });
  }
  return out;
}
