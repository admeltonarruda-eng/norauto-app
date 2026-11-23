import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { KpiCard } from '@/components/dados/KpiCard';
import { indicadoresSgq } from '@/lib/sgq/indicadores';
import type { Painel } from '@/lib/sgq/modelo';
import { semAnaliseCritica, situacaoRevisao } from '@/lib/sgq/controle-iso';
import { useControlesSgq, useEvidenciasSgq } from './useControlesSgq';

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
/** Indicadores do SGQ: lista mestre, fila de aprovação e quanto o envio já anda sozinho. */
export function IndicadoresSgq({ p }: { p: Painel }) {
  const ap = useQuery({ queryKey: ['sgq-aprendizados-total'], queryFn: async () => { const q = await supabase.from('sgq_aprendizados').select('id', { count: 'exact', head: true }).is('desfeito_em', null); if (q.error) throw q.error; return q.count ?? 0; } });
  const r = indicadoresSgq(p.documentos, p.versoes, p.decisoes, ap.data ?? 0);
  const ctrl = useControlesSgq().data ?? [], hoje = new Date().toISOString();
  const sit = p.documentos.map((d) => situacaoRevisao(d.id, p.versoes, p.decisoes, ctrl.find((c) => c.documento_id === d.id), hoje).situacao);
  const ev = useEvidenciasSgq().data ?? [], ativos = p.documentos.filter((d) => !ctrl.find((c) => c.documento_id === d.id)?.obsoleto);
  const semResp = ativos.filter((d) => !ctrl.find((c) => c.documento_id === d.id)?.responsavel_id).length, semAnalise = ativos.filter((d) => semAnaliseCritica(d.id, ev, hoje)).length;
  const n = (k: string) => sit.filter((x) => x === k).length;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Documentos com aprovação" valor={pct(r.pctVigentes)} fonte={`${r.comAprovacao} de ${r.documentos}`} tom={r.pctVigentes != null && r.pctVigentes < 0.8 ? 'atencao' : undefined} />
        <KpiCard titulo="Aguardando aprovação" valor={r.aguardandoDecisao} fonte={`${r.aguardandoMais7Dias} há mais de 7 dias`} tom={r.aguardandoMais7Dias ? 'atencao' : undefined} />
        <KpiCard titulo="Tempo médio até decidir" valor={r.diasMedioAteDecisao == null ? '—' : `${r.diasMedioAteDecisao.toFixed(1)} dias`} fonte="Recebimento → 1ª decisão" />
        <KpiCard titulo="Lançados sozinhos" valor={pct(r.pctAutomatico)} fonte={`${r.aprendizados} aprendizado(s) com conferências`} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard titulo="Revisões vencidas" valor={n('vencida')} fonte="Revisão periódica ISO 9001" tom={n('vencida') ? 'atencao' : undefined} />
        <KpiCard titulo="Revisões a vencer (60 dias)" valor={n('a_vencer')} fonte="Prazo por documento (padrão 24 meses)" />
        <KpiCard titulo="Sem responsável" valor={semResp} fonte="Documentos ativos" tom={semResp ? 'atencao' : undefined} />
        <KpiCard titulo="Sem análise crítica (12 meses)" valor={semAnalise} fonte="Evidências ISO 9001" tom={semAnalise ? 'atencao' : undefined} />
        <KpiCard titulo="Obsoletos" valor={n('obsoleto')} fonte="Não recebem novas versões" />
      </div>
      {r.meses.length > 0 && <p className="text-xs text-muted-foreground">Por mês (recebidas / sozinhas): {r.meses.map((m) => `${m.mes.slice(5)}/${m.mes.slice(2, 4)} ${m.recebidas}/${m.automaticas}`).join(' · ')}</p>}
    </div>
  );
}
