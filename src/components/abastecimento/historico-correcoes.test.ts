import { describe, expect, it } from 'vitest';
import { consolidarCorrecoes, metricasCorrecoes, podeDesfazerCorrecao, type AjusteHistorico, type PlacaHistorico } from './historico-correcoes';
const ajuste: AjusteHistorico = { id: 'a', placa: 'ABC1234', litros_orig: 1, litros_novo: 20, valor_orig: 100, valor_novo: 100, combustivel_orig: null, combustivel_novo: 'ARLA', excluido: false, regra: 'balde_arla', motivo: 'Balde de 20 L', confianca: 'alta', automatica: true, status: 'aplicada', criado_em: '2026-11-22T10:00:00Z' };
const placa: PlacaHistorico = { placa_origem: 'ABC1235', placa_correta: 'ABC1234', motivo: 'Histórico de km', origem: 'automatica', confianca: 95, evidencias: null, rejeitada: false, created_at: '2026-11-22T11:00:00Z' };
describe('Histórico consolidado', () => {
  it('reúne placas e ajustes mais recentes primeiro, preservando motivos e valores', () => {
    const itens = consolidarCorrecoes([ajuste], [placa]);
    expect(itens.map(i => i.id)).toEqual(['placa:ABC1235', 'ajuste:a']);
    expect(itens[1]?.registro.motivo).toBe('Balde de 20 L');
    expect(ajuste.valor_novo).toBe(100);
  });
  it('permite desfazer ajustes ativos e não oferece nova reversão aos já desfeitos', () => {
    const itens = consolidarCorrecoes([ajuste, { ...ajuste, id: 'b', status: 'desfeita' }], []);
    expect(itens.map(podeDesfazerCorrecao)).toEqual([true, false]);
  });
  it('permite desfazer placas ativas, mas não placas rejeitadas', () => {
    expect(consolidarCorrecoes([], [placa, { ...placa, placa_origem: 'DEF1234', rejeitada: true }]).map(podeDesfazerCorrecao)).toEqual([true, false]);
  });
  it('conta apenas correções automáticas ainda aplicadas, excluindo manuais e substituídas', () => {
    expect(metricasCorrecoes([ajuste, { ...ajuste, automatica: false }, { ...ajuste, status: 'substituida' }, { ...ajuste, status: 'superada' }, { ...ajuste, status: 'mantido' }], [placa, { ...placa, origem: 'manual' }], [], []).aplicadas).toBe(2);
  });
  it('conta reversões automáticas de produtos/litros e placas sem contar manuais', () => {
    expect(metricasCorrecoes([{ ...ajuste, status: 'desfeita' }, { ...ajuste, status: 'desfeita', automatica: false }], [{ ...placa, rejeitada: true }, { ...placa, rejeitada: true, origem: 'manual' }], [], []).desfeitas).toBe(2);
  });
  it('conta cada abastecimento aguardando uma vez mesmo presente nas duas filas', () => {
    expect(metricasCorrecoes([], [], ['a', 'b'], ['b', 'c']).aguardando).toBe(3);
  });
});