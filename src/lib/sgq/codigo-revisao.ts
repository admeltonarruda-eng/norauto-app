import { formatarRevisao } from './revisao-inicial';
/** Código do documento ≠ revisão do documento. O valor guardado nunca muda; estas funções só separam para exibir. */
export type CodigoSeparado = { codigo: string; revisaoNoCodigo: string | null; dataNoCodigo: string | null };

/** "PES – QUA-001-REV1-23/01/26" → código "PES.QUA-001", revisão "REV1", data "23/01/26". */
export function separarCodigo(bruto: string | null | undefined): CodigoSeparado {
  if (!bruto) return { codigo: '', revisaoNoCodigo: null, dataNoCodigo: null };
  let s = bruto.trim();
  const data = s.match(/[-\s]*(\d{2}\/\d{2}\/\d{2,4})\s*$/);
  if (data) s = s.slice(0, data.index).trim();
  const rev = s.match(/[-\s_]*(REV(?:IS[AÃ]O)?\.?\s*\d{1,3})\s*$/i);
  if (rev) s = s.slice(0, rev.index).trim();
  const codigo = s.replace(/\s*[–—-]\s*(?=[A-Z]{2,}-\d)/, '.').replace(/\s+/g, ' ');
  return { codigo, revisaoNoCodigo: rev ? rev[1]!.toUpperCase().replace(/\s+/g, '') : null, dataNoCodigo: data ? data[1]! : null };
}

export type CorrecaoRevisao = { versao_id: string; revisao_anterior: string; revisao_nova: string };
/** Revisão que vale para a versão: a corrigida (recadastro auditado) ou a recebida. */
export function revisaoEfetiva(v: { id: string; revisao: string }, correcoes: CorrecaoRevisao[]): string {
  return correcoes.find((c) => c.versao_id === v.id)?.revisao_nova ?? formatarRevisao(v.revisao);
}
