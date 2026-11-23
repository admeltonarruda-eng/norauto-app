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

export type HistCtrl = { documento_id: string; responsavel_id: string | null; responsavel_nome: string | null; obsoleto: boolean; vigente_desde: string };
/** Controle como estava na data: responsável/obsoleto pela última mudança registrada até ela (sem registro = sem responsável, ativo); prazo = atual. */
export function controlesNaData(ctrl: readonly Controle[], hist: readonly HistCtrl[], docs: readonly Documento[], ref: string): Controle[] {
  return docs.map((d) => {
    const c = ctrl.find((x) => x.documento_id === d.id), h = hist.filter((x) => x.documento_id === d.id && x.vigente_desde.slice(0, 10) <= ref).sort((a, b) => a.vigente_desde.localeCompare(b.vigente_desde)).pop();
    return { documento_id: d.id, periodicidade_meses: c?.periodicidade_meses ?? 24, obsoleto_motivo: null, obsoleto: h?.obsoleto ?? false, responsavel_id: h?.responsavel_id ?? null, responsavel_nome: h?.responsavel_nome ?? null };
  });
}
/** Histórico mensal recalculado no fim de cada mês com aprovações, evidências, responsável e obsoleto vigentes até aquela data. */
export function historicoMensalIso(docs: readonly Documento[], versoes: readonly Versao[], decisoes: readonly Decisao[], ctrl: readonly Controle[], ev: readonly Ev[], hoje: string, meses = 12, hist?: readonly HistCtrl[]) {
  const h = new Date(`${hoje.slice(0, 10)}T12:00:00Z`), out = [];
  for (let i = meses - 1; i >= 0; i--) {
    const fim = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - i + 1, 0)).toISOString().slice(0, 10), ref = fim > hoje.slice(0, 10) ? hoje.slice(0, 10) : fim;
    const ds = docs.filter((d) => d.criado_em.slice(0, 10) <= ref), dec = decisoes.filter((d) => d.decidido_em.slice(0, 10) <= ref), e = ev.filter((x) => x.data <= ref);
    const linhas = linhasSituacaoIso(ds, versoes, dec, hist ? controlesNaData(ctrl, hist, ds, ref) : ctrl, e, ref);
    out.push({ mes: fim.slice(0, 7), ref, linhas, ...resumoIso(linhas) });
  }
  return out;
}
