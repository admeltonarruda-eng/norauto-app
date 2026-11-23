import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { KpiCard } from '@/components/dados/KpiCard';
import { indicadoresSgq } from '@/lib/sgq/indicadores';
import type { Painel } from '@/lib/sgq/modelo';

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
/** Indicadores do SGQ: lista mestre, fila de aprovação e quanto o envio já anda sozinho. */
export function IndicadoresSgq({ p }: { p: Painel }) {
  const ap = useQuery({ queryKey: ['sgq-aprendizados-total'], queryFn: async () => { const q = await supabase.from('sgq_aprendizados').select('id', { count: 'exact', head: true }).is('desfeito_em', null); if (q.error) throw q.error; return q.count ?? 0; } });
  const r = indicadoresSgq(p.documentos, p.versoes, p.decisoes, ap.data ?? 0);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Documentos com aprovação" valor={pct(r.pctVigentes)} fonte={`${r.comAprovacao} de ${r.documentos}`} tom={r.pctVigentes != null && r.pctVigentes < 0.8 ? 'atencao' : undefined} />
        <KpiCard titulo="Aguardando aprovação" valor={r.aguardandoDecisao} fonte={`${r.aguardandoMais7Dias} há mais de 7 dias`} tom={r.aguardandoMais7Dias ? 'atencao' : undefined} />
        <KpiCard titulo="Tempo médio até decidir" valor={r.diasMedioAteDecisao == null ? '—' : `${r.diasMedioAteDecisao.toFixed(1)} dias`} fonte="Recebimento → 1ª decisão" />
        <KpiCard titulo="Lançados sozinhos" valor={pct(r.pctAutomatico)} fonte={`${r.aprendizados} aprendizado(s) com conferências`} />
      </div>
      {r.meses.length > 0 && <p className="text-xs text-muted-foreground">Por mês (recebidas / sozinhas): {r.meses.map((m) => `${m.mes.slice(5)}/${m.mes.slice(2, 4)} ${m.recebidas}/${m.automaticas}`).join(' · ')}</p>}
    </div>
  );
}
