import { describe, expect, it } from 'vitest';
import { csvAuditoriaRevisao, linhasAuditoriaRevisao } from './auditoria-revisao';
const docs = [{ id: 'd', codigo: 'POL.QUA-001', titulo: 'Política' }];
describe('relatório de auditoria de revisões', () => {
  it('junta correções e padronizações com original, normalizado, notas, usuário e data', () => {
    const l = linhasAuditoriaRevisao(docs, [{ id: 'v', documento_id: 'd', numero: 2, revisao: '002 (ajuste)', observacao: 'Revisão padronizada para 3 casas: informada "2 (ajuste)" → gravada "002 (ajuste)".', enviado_por: 'Ana', enviado_em: '2026-11-22T10:00:00Z' }], [{ versao_id: 'v', revisao_anterior: '2.0', revisao_nova: '002', motivo: 'Padronização', criado_em: '2026-11-23T10:00:00Z', usuario_id: null }], () => 'Sistema');
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ original: '2.0', normalizada: '002', usuario: 'Sistema' });
    expect(l[1]).toMatchObject({ original: '2 (ajuste)', normalizada: '002 (ajuste)', usuario: 'Ana' });
    expect(csvAuditoriaRevisao(l)).toContain('"2 (ajuste)";"002 (ajuste)"');
  });
});
