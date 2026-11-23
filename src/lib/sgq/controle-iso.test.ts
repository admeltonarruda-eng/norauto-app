import { describe, expect, it } from 'vitest';
import { situacaoRevisao } from './controle-iso';
const vs = [{ id: 'v1', documento_id: 'a' }] as never[];
const ap = [{ versao_id: 'v1', decisao: 'aprovado', vigencia: '2024-11-01', decidido_em: '2024-10-30T00:00:00Z' }] as never[];
describe('revisão periódica ISO', () => {
  it('24 meses a partir da vigência aprovada', () => {
    expect(situacaoRevisao('a', vs, ap, undefined, '2026-11-23')).toMatchObject({ situacao: 'vencida', proxima: '2026-11-01' });
    expect(situacaoRevisao('a', vs, ap, undefined, '2026-10-01').situacao).toBe('a_vencer');
    expect(situacaoRevisao('a', vs, ap, { documento_id: 'a', periodicidade_meses: 36, obsoleto: false, obsoleto_motivo: null }, '2026-11-23').situacao).toBe('em_dia');
  });
  it('obsoleto prevalece', () => {
    expect(situacaoRevisao('a', vs, ap, { documento_id: 'a', periodicidade_meses: 24, obsoleto: true, obsoleto_motivo: 'substituído' }, '2026-11-23').situacao).toBe('obsoleto');
  });
});
import { semAnaliseCritica } from './controle-iso';
describe('evidência de análise crítica', () => {
  it('vale por 12 meses', () => {
    const ev = [{ documento_id: 'a', tipo: 'analise_critica', data: '2026-01-10' }];
    expect(semAnaliseCritica('a', ev, '2026-11-23')).toBe(false);
    expect(semAnaliseCritica('a', ev, '2027-02-01')).toBe(true);
  });
});
