import { expect,it } from 'vitest';
import { extrairRevisoes,normalizarRevisao } from './revisao';
import { reconhecerDocumento } from './reconhecimento';
const cabecalhoEnviado='POL.QUA-001\nRev. Atual: 01\nEmissão inicial:\n14/05/2026\nÚltima Revisão:\ndd/mm/aaaa\nINTERNO';
it('preserva 01 explícito no cabeçalho enviado sem confundir código ou emissão',()=>{
 expect(extrairRevisoes(cabecalhoEnviado,'Cabeçalho')).toEqual([{valor:'01',trecho:'Rev. Atual: 01',fonte:'Cabeçalho'}]);
 expect(reconhecerDocumento('POL.QUA-001.pdf',cabecalhoEnviado,[]).revisao).toBe('001');
});
it('reconhece rótulo de revisão atual e número separados por quebra de linha',()=>{
 expect(extrairRevisoes('Revisão Atual:\n001','pdf')[0]?.valor).toBe('001');
});
it('não presume revisão no primeiro recebimento sem rótulo explícito',()=>{
 expect(reconhecerDocumento('POL.QUA-001.pdf','POL.QUA-001\nEmissão inicial: 14/05/2026',[]).revisao).toBe('');
});
it('cabeçalho atual contraditório com nome exige conferência',()=>{
 const r=reconhecerDocumento('POL.QUA-001_REV02.pdf',cabecalhoEnviado,[]);
 expect(r.revisao).toBe('');
 expect(r.alertas).toContain('Revisões diferentes no nome ou conteúdo. Informe a revisão correta após conferir o original.');
});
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