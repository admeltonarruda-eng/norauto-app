import { describe, expect, it } from 'vitest';
import { linhasSituacaoIso, resumoIso } from './situacao-iso';
const doc = (id: string) => ({ id, codigo: id, titulo: id, categoria: 'procedimentos', filial_id: null, importacao_id: null, linha_fonte: null, versao_fonte: null, metadados: {}, criado_por: null, criado_em: '2026-01-01' }) as never;
describe('situação ISO', () => {
  it('conforme só com aprovação em dia, responsável e análise crítica em 12 meses; obsoleto fora da conta', () => {
    const versoes = [{ id: 'v1', documento_id: 'a' }, { id: 'v2', documento_id: 'b' }] as never;
    const decisoes = [{ versao_id: 'v1', decisao: 'aprovado', vigencia: '2026-01-01', decidido_em: '2026-01-01' }, { versao_id: 'v2', decisao: 'aprovado', vigencia: '2026-01-01', decidido_em: '2026-01-01' }] as never;
    const ctrl = [{ documento_id: 'a', periodicidade_meses: 24, obsoleto: false, obsoleto_motivo: null, responsavel_id: 'u', responsavel_nome: 'Ana' }, { documento_id: 'c', periodicidade_meses: 24, obsoleto: true, obsoleto_motivo: 'x' }];
    const l = linhasSituacaoIso([doc('a'), doc('b'), doc('c')], versoes, decisoes, ctrl, [{ documento_id: 'a', tipo: 'analise_critica', data: '2026-06-01' }], '2026-11-23');
    expect(l.map((x) => x.conforme)).toEqual([true, false, false]);
    expect(l[1]?.pendencias).toEqual(['Sem responsável', 'Sem análise crítica em 12 meses']);
    const r = resumoIso(l);
    expect([r.ativos, r.conformes, r.pctConformidade, r.obsoletos]).toEqual([2, 1, 0.5, 1]);
  });
});
import { historicoMensalIso } from './situacao-iso';
describe('histórico mensal ISO', () => {
  it('só conta aprovação e evidência até o fim de cada mês', () => {
    const d = { id: 'a', codigo: 'a', titulo: 'a', criado_em: '2026-01-01' } as never;
    const h = historicoMensalIso([d], [{ id: 'v', documento_id: 'a' }] as never, [{ versao_id: 'v', decisao: 'aprovado', vigencia: '2026-10-10', decidido_em: '2026-10-10' }] as never,
      [{ documento_id: 'a', periodicidade_meses: 24, obsoleto: false, obsoleto_motivo: null, responsavel_id: 'u' }], [{ documento_id: 'a', tipo: 'analise_critica', data: '2026-11-05' }], '2026-11-23', 3);
    expect(h.map((x) => [x.mes, x.semAprovacao, x.conformes])).toEqual([['2026-09', 1, 0], ['2026-10', 0, 0], ['2026-11', 0, 1]]);
  });
});
describe('histórico ISO com datas de responsável e obsoleto', () => {
  it('responsável conta só a partir do mês em que foi definido; obsoleto sai da conta só depois', () => {
    const d = { id: 'a', codigo: 'a', titulo: 'a', criado_em: '2026-01-01' } as never;
    const ctrl = [{ documento_id: 'a', periodicidade_meses: 24, obsoleto: true, obsoleto_motivo: 'x', responsavel_id: 'u' }];
    const hist = [{ documento_id: 'a', responsavel_id: 'u', responsavel_nome: 'Ana', obsoleto: false, vigente_desde: '2026-10-05T10:00:00Z' }, { documento_id: 'a', responsavel_id: 'u', responsavel_nome: 'Ana', obsoleto: true, vigente_desde: '2026-11-10T10:00:00Z' }];
    const h = historicoMensalIso([d], [], [], ctrl, [], '2026-11-23', 3, hist);
    expect(h.map((x) => [x.mes, x.semResponsavel, x.obsoletos])).toEqual([['2026-09', 1, 0], ['2026-10', 0, 0], ['2026-11', 0, 1]]);
  });
});
