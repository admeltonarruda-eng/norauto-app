import { describe, it, expect } from 'vitest';
import { normalizarEventos, filtrarEventos } from './linha-auditoria';
describe('linha do tempo de auditoria', () => {
  const ev = normalizarEventos({ chamados: [{ id: '1', created_at: '2026-11-20T10:00:00Z', de: 'aberto', para: 'resolvido', motivo: null, usuario_id: null }], sgq: [{ id: '2', ocorrido_em: '2026-11-22T10:00:00Z', evento: 'base_recadastrada_000', documento_id: null, usuario_id: null }] }, () => 'Sistema');
  it('ordena do mais recente para o mais antigo', () => { expect(ev.map((e) => e.origem)).toEqual(['sgq', 'chamados']); });
  it('filtra por período e origem', () => {
    expect(filtrarEventos(ev, { origem: 'todas', busca: '', de: '2026-11-21', ate: '' })).toHaveLength(1);
    expect(filtrarEventos(ev, { origem: 'chamados', busca: '', de: '', ate: '' })[0]?.acao).toBe('aberto → resolvido');
  });
});
