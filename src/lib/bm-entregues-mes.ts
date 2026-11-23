/** Previsto × realizado de BMs entregues ao cliente por mês (competência do ciclo de faturamento).
 * Previsto = ciclos do mês. Realizado = ciclos com envio registrado (robô ou "Enviar agora" em measurement_dispatches,
 * ou data de envio ao cliente no ciclo) — cada ciclo conta uma vez, sem duplicar. */
export type CicloBm = { id: string; competencia: string; bmm_previsto: string | null; enviado_cliente_em: string | null };
export type EnvioBm = { billing_cycle_id: string | null; status: string };
export type LinhaMes = { mes: string; previsto: number; realizado: number; pendente: number; atrasado: number; pct: number | null };

export function bmEntreguesPorMes(ciclos: CicloBm[], envios: EnvioBm[], hoje = new Date().toISOString().slice(0, 10)): LinhaMes[] {
  const enviados = new Set(envios.filter((e) => e.status === 'enviado' && e.billing_cycle_id).map((e) => e.billing_cycle_id as string));
  const meses = new Map<string, LinhaMes>();
  for (const c of ciclos) {
    const mes = c.competencia.slice(0, 7);
    const l = meses.get(mes) ?? { mes, previsto: 0, realizado: 0, pendente: 0, atrasado: 0, pct: null };
    l.previsto++;
    if (enviados.has(c.id) || c.enviado_cliente_em) l.realizado++;
    else { l.pendente++; if (c.bmm_previsto && c.bmm_previsto < hoje) l.atrasado++; }
    meses.set(mes, l);
  }
  return [...meses.values()].map((l) => ({ ...l, pct: l.previsto ? Math.round((l.realizado / l.previsto) * 1000) / 10 : null })).sort((a, b) => a.mes.localeCompare(b.mes));
}
