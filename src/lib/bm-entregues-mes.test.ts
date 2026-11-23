import { describe, it, expect } from 'vitest';
import { bmEntreguesPorMes } from './bm-entregues-mes';
describe('BMs entregues por mês', () => {
  it('conta cada ciclo uma vez, somando robô, manual e data no ciclo', () => {
    const r = bmEntreguesPorMes(
      [{ id: 'a', competencia: '2026-11-01', bmm_previsto: '2026-11-05', enviado_cliente_em: null }, { id: 'b', competencia: '2026-11-01', bmm_previsto: '2026-11-05', enviado_cliente_em: '2026-11-06' }, { id: 'c', competencia: '2026-11-01', bmm_previsto: '2026-11-05', enviado_cliente_em: null }],
      [{ billing_cycle_id: 'a', status: 'enviado' }, { billing_cycle_id: 'a', status: 'enviado' }, { billing_cycle_id: 'b', status: 'enviado' }, { billing_cycle_id: 'c', status: 'aguardando_email' }],
      '2026-11-20');
    expect(r[0]).toEqual({ mes: '2026-11', previsto: 3, realizado: 2, pendente: 1, atrasado: 1, pct: 66.7 });
  });
});
