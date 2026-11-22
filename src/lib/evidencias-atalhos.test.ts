import { expect, it } from 'vitest';
import { reconhecerAtalho, diferencasTexto, compararNumero, lerExtracaoBm } from './evidencias-atalhos';
it('reconhece os três comandos e recusa ações não previstas', () => {
  for (const a of ['/conferir', '/comparar', '/rastrear'] as const) expect(reconhecerAtalho(a)).toBe(a);
  expect(reconhecerAtalho('/aprovar')).toBeNull();
  expect(reconhecerAtalho('/conferir e aprovar')).toBeNull();
});
it('cita somente trechos literais e linhas da versão de origem', () => {
  const r = diferencasTexto({ id: 'v1', nome: 'POP.pdf', texto: 'Código POP\nPrazo 7 dias' }, { id: 'v2', nome: 'POP2.pdf', texto: 'Código POP\nPrazo 30 dias' });
  expect(r).toHaveLength(2); expect(r[0]?.base).toBe('Prazo 7 dias'); expect(r[0]?.fonte).toContain('v1'); expect(r[1]?.encontrado).toBe('Prazo 30 dias'); expect(r[1]?.fonte).toContain('linha de texto extraído 2');
});
it('não declara igualdade quando falta texto', () => expect(diferencasTexto({ id:'a', nome:'a', texto:'' }, { id:'b', nome:'b', texto:'Regra' })[0]?.id).toBe('sem-texto'));
it('detecta remoção de repetição sem inventar mudança de regra', () => expect(diferencasTexto({id:'a',nome:'a',texto:'Regra\nRegra'}, {id:'b',nome:'b',texto:'Regra'})[0]?.criterio).toBe('Removido'));
it('preserva valores ausentes e centavos em diferenças de medição', () => {
  expect(compararNumero('1','Valor',3966.89,4801.34,'BM × medição',true).diferenca).toContain('834,45');
  expect(compararNumero('2','Valor',null,0,'Documento',true).base).toBe('—');
  expect(compararNumero('2','Valor',null,0,'Documento',true).diferenca).toBe('Sem base para comparar');
});
it('lê o formato BMM já registrado sem alterar campos de origem',()=>{
 const x={totalBm:3300,numeroContrato:'007/2026',mesExecucao:'NOVEMBRO',periodoInicio:'2026-10-16',periodoFim:'2026-11-15'};
 expect(lerExtracaoBm(x)).toEqual({valor:3300,contrato:'007/2026',competencia:'NOVEMBRO',inicio:'2026-10-16',fim:'2026-11-15'});
 expect(x.totalBm).toBe(3300);
});
it('lê o formato BM da IA e não converte ausência em zero',()=>{
 expect(lerExtracaoBm({valor_total:4801.34,contrato_numero:'CTR007.2025'})).toEqual({valor:4801.34,contrato:'CTR007.2025',competencia:null,inicio:null,fim:null});
 expect(lerExtracaoBm({} )?.valor).toBeNull();
});