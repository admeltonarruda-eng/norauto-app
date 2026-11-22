import { expect,it } from 'vitest';
import { extrairRevisoes,normalizarRevisao } from './revisao';
it('reconhece Revisão A3 e valor 02 em B3 com coordenadas',()=>{
 const r=extrairRevisoes('Aba: Controle\nA3: Revisão\nB3: 02','arquivo.xlsx',true);
 expect(r[0]?.valor).toBe('02');expect(r[0]?.fonte).toBe('Controle · A3 → B3');expect(r[0]?.trecho).toBe('A3: Revisão\nB3: 02');
});
it('aceita valor explícito logo abaixo do rótulo',()=>expect(extrairRevisoes('Aba: Controle\nB2: Versão\nB3: 2.0','x',true)[0]?.valor).toBe('2.0'));
it('não escolhe entre duas células numéricas próximas',()=>expect(extrairRevisoes('Aba: Controle\nA3: Revisão\nB3: 01\nC3: 02','x',true)).toEqual([]));
it('não usa data como revisão numérica',()=>{
 expect(extrairRevisoes('Data de revisão: 22/11/2026\nÚltima revisão: 22.11.2026','pdf')).toEqual([]);
 expect(extrairRevisoes('Aba: Controle\nA3: Revisão\nB3: 2026-11-22','x',true)).toEqual([]);
});
it('não usa células da aba Histórico de Revisões como revisão atual',()=>expect(extrairRevisoes('Aba: Histórico de Revisões\nA3: Revisão\nB3: 01','x',true)).toEqual([]));
it('revisão substituída não disputa com revisão atual',()=>expect(extrairRevisoes('Versão 2.0 (substitui integralmente a versão 1.0)','pdf').map(r=>r.valor)).toEqual(['2.0']));
it('v2.0 em nome com extensão é revisão válida',()=>expect(extrairRevisoes('politica_v2.0.pdf','arquivo')[0]?.valor).toBe('2.0'));
it('normaliza rótulos equivalentes sem inventar revisão',()=>{
 expect(normalizarRevisao('REV02')).toBe('2');expect(normalizarRevisao('2.0')).toBe('2');expect(normalizarRevisao('')).toBe('');
});