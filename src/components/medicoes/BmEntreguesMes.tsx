import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { bmEntreguesPorMes } from '@/lib/bm-entregues-mes';

const rotuloMes = (m: string) => { const [a, b] = m.split('-'); return `${b}/${a?.slice(2)}`; };

/** Quadro: BMs aprovados entregues ao cliente por mês — previsto × realizado e acompanhamento. */
export function BmEntreguesMes() {
  const q = useQuery({
    queryKey: ['bm-entregues-mes'],
    queryFn: async () => {
      const desde = new Date(); desde.setMonth(desde.getMonth() - 11); const ini = `${desde.toISOString().slice(0, 7)}-01`;
      const c = await supabase.from('billing_cycles').select('id,competencia,bmm_previsto,enviado_cliente_em').gte('competencia', ini).limit(5000);
      if (c.error) throw c.error;
      const ids = (c.data ?? []).map((x) => x.id);
      const e = ids.length ? await supabase.from('measurement_dispatches').select('billing_cycle_id,status').in('billing_cycle_id', ids) : { data: [], error: null };
      if (e.error) throw e.error;
      return bmEntreguesPorMes(c.data ?? [], e.data ?? []);
    },
  });
  const linhas = q.data ?? [];
  const atual = linhas[linhas.length - 1];
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">BMs aprovados entregues ao cliente · previsto × realizado</h2>
          <p className="text-xs text-muted-foreground">Por mês de competência. Soma envios do robô e do "Enviar agora"; cada ciclo conta uma vez.</p>
        </div>
        <Link to="/medicoes/automacao" className="text-sm text-primary underline-offset-2 hover:underline">Acompanhar envios</Link>
      </div>
      {q.isLoading && <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>}
      {q.error && <p className="mt-3 text-sm text-destructive">Não foi possível carregar os envios.</p>}
      {!q.isLoading && !q.error && !linhas.length && <p className="mt-3 text-sm text-muted-foreground">Nenhum ciclo de faturamento nos últimos 12 meses.</p>}
      {atual && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[['Previsto no mês', atual.previsto], ['Entregues', atual.realizado], ['Pendentes', atual.pendente], ['Em atraso', atual.atrasado]].map(([t, v]) => (
            <div key={t} className="rounded-md border p-2"><p className="text-xs text-muted-foreground">{t} · {rotuloMes(atual.mes)}</p><p className="font-mono text-xl">{v}</p></div>
          ))}
        </div>
      )}
      {linhas.length > 0 && (
        <>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer>
              <BarChart data={linhas.map((l) => ({ ...l, mesR: rotuloMes(l.mes) }))}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="mesR" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="previsto" name="Previsto" fill="var(--color-chart-3)" />
                <Bar dataKey="realizado" name="Entregues" fill="var(--color-chart-1)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Mês</th><th>Previsto</th><th>Entregues</th><th>Pendentes</th><th>Em atraso</th><th>% realizado</th></tr></thead>
              <tbody>{[...linhas].reverse().map((l) => (
                <tr key={l.mes} className="border-t"><td className="py-1">{rotuloMes(l.mes)}</td><td>{l.previsto}</td><td>{l.realizado}</td><td>{l.pendente}</td><td className={l.atrasado ? 'font-semibold text-destructive' : ''}>{l.atrasado}</td><td>{l.pct == null ? '—' : `${l.pct.toLocaleString('pt-BR')}%`}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
