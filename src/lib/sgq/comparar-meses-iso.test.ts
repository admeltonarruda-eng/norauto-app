import { describe, expect, it } from 'vitest';
import { compararMesesIso, resumoIso, type LinhaIso } from './situacao-iso';
const L = (id: string, situacao: LinhaIso['situacao'], conforme: boolean): LinhaIso => ({ id, codigo: id, titulo: id, situacao, situacaoLabel: '', proxima: null, responsavel: null, ultimaAnalise: null, evidencias: 0, pendencias: [], conforme });
const M = (mes: string, linhas: LinhaIso[]) => ({ mes, linhas, ...resumoIso(linhas) });
describe('compararMesesIso', () => {
  it('destaca conformidade, revisões vencidas e obsoletos', () => {
    const c = compararMesesIso(M('2026-10', [L('a', 'em_dia', true), L('b', 'em_dia', true), L('c', 'vencida', false)]), M('2026-11', [L('a', 'vencida', false), L('b', 'obsoleto', false), L('c', 'em_dia', true), L('d', 'em_dia', true)]));
    expect(c.deltaConformidadePp).toBe(0);
    expect(c.revisaoVenceu.map((x) => x.id)).toEqual(['a']);
    expect(c.revisaoRegularizada.map((x) => x.id)).toEqual(['c']);
    expect(c.viraramObsoletos.map((x) => x.id)).toEqual(['b']);
    expect(c.deltaObsoletos).toBe(1);
    expect(c.novos.map((x) => x.id)).toEqual(['d']);
    expect(c.deixaramConformes.map((x) => x.id)).toEqual(['a']);
  });
});
