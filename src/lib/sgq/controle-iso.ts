// Controles ISO 9001 (7.5) do SGQ (browser-safe): revisão periódica a partir da última aprovação e obsoletos.
import type { Decisao, Versao } from './modelo';

export const PERIODICIDADE_PADRAO_MESES = 24;
export const AVISO_REVISAO_DIAS = 60;
export type Controle = { documento_id: string; periodicidade_meses: number; obsoleto: boolean; obsoleto_motivo: string | null; responsavel_id?: string | null; responsavel_nome?: string | null };
export type SituacaoRevisao = 'obsoleto' | 'sem_aprovacao' | 'em_dia' | 'a_vencer' | 'vencida';
export const SITUACAO_REVISAO_LABEL: Record<SituacaoRevisao, string> = { obsoleto: 'Obsoleto', sem_aprovacao: 'Sem aprovação', em_dia: 'Revisão em dia', a_vencer: 'Revisão a vencer', vencida: 'Revisão vencida' };

const somaMeses = (d: string, m: number) => { const x = new Date(`${d.slice(0, 10)}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };
/** Base = vigência (ou data) da aprovação mais recente; próxima revisão = base + periodicidade. */
export function situacaoRevisao(documento: string, versoes: readonly Versao[], decisoes: readonly Decisao[], c: Controle | undefined, hoje: string) {
  if (c?.obsoleto) return { situacao: 'obsoleto' as SituacaoRevisao, base: null, proxima: null };
  const ids = new Set(versoes.filter((v) => v.documento_id === documento).map((v) => v.id));
  const ap = decisoes.filter((d) => ids.has(d.versao_id) && d.decisao === 'aprovado').map((d) => (d.vigencia ?? d.decidido_em).slice(0, 10)).sort().pop();
  if (!ap) return { situacao: 'sem_aprovacao' as SituacaoRevisao, base: null, proxima: null };
  const proxima = somaMeses(ap, c?.periodicidade_meses ?? PERIODICIDADE_PADRAO_MESES);
  const faltam = (Date.parse(proxima) - Date.parse(hoje.slice(0, 10))) / 86_400_000;
  return { situacao: (faltam < 0 ? 'vencida' : faltam <= AVISO_REVISAO_DIAS ? 'a_vencer' : 'em_dia') as SituacaoRevisao, base: ap, proxima };
}

export type TipoEvidencia = 'analise_critica' | 'divulgacao' | 'auditoria' | 'acao_corretiva' | 'outro';
export const TIPO_EVIDENCIA_LABEL: Record<TipoEvidencia, string> = { analise_critica: 'Análise crítica', divulgacao: 'Divulgação / treinamento', auditoria: 'Auditoria', acao_corretiva: 'Ação corretiva', outro: 'Outro' };
/** Documento ativo sem análise crítica registrada nos últimos 12 meses. */
export function semAnaliseCritica(documento: string, evidencias: readonly { documento_id: string; tipo: string; data: string }[], hoje: string) {
  const limite = new Date(Date.parse(hoje.slice(0, 10)) - 365 * 86_400_000).toISOString().slice(0, 10);
  return !evidencias.some((e) => e.documento_id === documento && e.tipo === 'analise_critica' && e.data >= limite);
}
