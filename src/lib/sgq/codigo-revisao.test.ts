import { describe, it, expect } from 'vitest';
import { separarCodigo, revisaoEfetiva } from './codigo-revisao';
describe('código × revisão', () => {
  it('tira revisão e data do código das pesquisas', () => expect(separarCodigo('PES – QUA-001-REV1-23/01/26')).toEqual({ codigo: 'PES.QUA-001', revisaoNoCodigo: 'REV1', dataNoCodigo: '23/01/26' }));
  it('código limpo fica como está', () => expect(separarCodigo('ATA.QUA-005')).toEqual({ codigo: 'ATA.QUA-005', revisaoNoCodigo: null, dataNoCodigo: null }));
  it('base recadastrada vale 000; sem correção vale a recebida', () => {
    const c = [{ versao_id: 'a', revisao_anterior: '001', revisao_nova: '000' }];
    expect(revisaoEfetiva({ id: 'a', revisao: '001' }, c)).toBe('000');
    expect(revisaoEfetiva({ id: 'b', revisao: '002' }, c)).toBe('002');
  });
});
