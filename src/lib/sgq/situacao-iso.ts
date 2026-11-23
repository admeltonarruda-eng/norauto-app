// Situação consolidada dos controles ISO 9001 por documento (browser-safe): tela, indicadores e PDF usam a mesma regra.
import type { Decisao, Documento, Versao } from './modelo';
import { SITUACAO_REVISAO_LABEL, semAnaliseCritica, situacaoRevisao, type Controle, type SituacaoRevisao } from './controle-iso';

type Ev = { documento_id: string; tipo: string; data: string };
export type LinhaIso = { id: string; codigo: string; titulo: string; situacao: SituacaoRevisao; situacaoLabel: string; proxima: string | null; responsavel: string | null; ultimaAnalise: string | null; evidencias: number; pendencias: string[]; conforme: boolean };

export function linhasSituacaoIso(docs: readonly Documento[], versoes: readonly Versao[], decisoes: readonly Decisao[], ctrl: readonly Controle[], ev: readonly Ev[], hoje: string): LinhaIso[] {
  return docs.map((d) => {
    const c = ctrl.find((x) => x.documento_id === d.id), s = situacaoRevisao(d.id, versoes, decisoes, c, hoje);
    const meus = ev.filter((e) => e.documento_id === d.id), ua = meus.filter((e) => e.tipo === 'analise_critica').map((e) => e.data).sort().pop() ?? null;
    const pend: string[] = [];
    if (s.situacao !== 'obsoleto') {
      if (s.situacao === 'sem_aprovacao') pend.push('Sem versão aprovada');
      if (s.situacao === 'vencida') pend.push('Revisão periódica vencida');
      if (!c?.responsavel_id) pend.push('Sem responsável');
      if (semAnaliseCritica(d.id, ev, hoje)) pend.push('Sem análise crítica em 12 meses');
    }
    return { id: d.id, codigo: d.codigo ?? '—', titulo: d.titulo, situacao: s.situacao, situacaoLabel: SITUACAO_REVISAO_LABEL[s.situacao], proxima: s.proxima, responsavel: c?.responsavel_nome ?? null, ultimaAnalise: ua, evidencias: meus.length, pendencias: pend, conforme: s.situacao !== 'obsoleto' && pend.length === 0 };
  });
}

export function resumoIso(l: readonly LinhaIso[]) {
  const ativos = l.filter((x) => x.situacao !== 'obsoleto'), n = (k: SituacaoRevisao) => l.filter((x) => x.situacao === k).length;
  const conformes = ativos.filter((x) => x.conforme).length;
  return { total: l.length, ativos: ativos.length, conformes, pctConformidade: ativos.length ? conformes / ativos.length : null, emDia: n('em_dia'), aVencer: n('a_vencer'), vencidas: n('vencida'), semAprovacao: n('sem_aprovacao'), obsoletos: n('obsoleto'),
    semResponsavel: ativos.filter((x) => x.pendencias.includes('Sem responsável')).length, semAnalise: ativos.filter((x) => x.pendencias.includes('Sem análise crítica em 12 meses')).length, comEvidencia: ativos.filter((x) => x.evidencias > 0).length };
}
