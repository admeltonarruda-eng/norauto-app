import { expect,it } from 'vitest';
import { reavaliarConferencia,diferencasSugestao,preencherConferencia,conferirRevisaoPreenchida } from './conferencia-arquivo';
import type { ReconhecimentoDocumento } from './reconhecimento';
const r:ReconhecimentoDocumento={documento:'',revisao:'',tipo:'anexo',candidatos:[],fontes:[],alertas:[],relacoes:[]};
const l={documento:'principal',revisao:'02',confirmado:true,anexoConfirmado:true,path:'principal/arquivo.pdf',reconhecimento:r};
it('reavaliação idêntica mantém destino e revisão manuais conferidos',()=>expect(reavaliarConferencia(l,r,{documento:true,revisao:true})).toEqual(l));
it('nova sugestão não sobrescreve escolhas manuais',()=>{
 const novo={...r,documento:'outro',revisao:'03'};const x=reavaliarConferencia(l,novo,{documento:true,revisao:true});
 expect(x.documento).toBe('principal');expect(x.revisao).toBe('02');expect(x.path).toBe('principal/arquivo.pdf');
 expect(x.confirmado).toBe(false);expect(x.anexoConfirmado).toBe(false);
 expect(diferencasSugestao(x.documento,x.revisao,novo)).toHaveLength(2);
});
it('alteração automática de destino descarta caminho e confirmações anteriores',()=>{
 const x=reavaliarConferencia(l,{...r,documento:'outro'},{documento:false,revisao:true});
 expect(x.documento).toBe('outro');expect(x.path).toBe('');expect(x.confirmado).toBe(false);expect(x.anexoConfirmado).toBe(false);
});
it('evidência nova exige nova conferência mesmo mantendo escolha manual',()=>{
 const x=reavaliarConferencia(l,{...r,alertas:['Código contraditório']},{documento:true,revisao:true});
 expect(x.confirmado).toBe(false);expect(x.anexoConfirmado).toBe(false);expect(x.documento).toBe('principal');
});
it('revisões equivalentes não geram diferença falsa',()=>expect(diferencasSugestao('','REV02',{...r,revisao:'2.0'})).toEqual([]));
it('valor manual vazio não é preenchido sem autorização',()=>expect(reavaliarConferencia({...l,revisao:''},{...r,revisao:'03'},{documento:true,revisao:true}).revisao).toBe(''));
it('retentativa mantém caminho recebido no mesmo destino',()=>expect(reavaliarConferencia(l,r,{documento:true,revisao:true}).path).toBe('principal/arquivo.pdf'));
it('preenche 001 quando revisão não foi extraída, sem declarar evidência falsa',()=>{
 expect(preencherConferencia(r).revisao).toBe('000');expect(r.revisao).toBe('');
 expect(preencherConferencia(r).observacao).toContain('não extraída do arquivo');
 expect(conferirRevisaoPreenchida(r,'000')).toHaveLength(2);
});
it('revisão explícita 00 sem histórico de cadastro vira 000 de 3 dígitos',()=>{
 const x={...r,revisao:'00',fontes:[{campo:'Revisão / versão',valor:'00',fonte:'Cabeçalho do texto extraído',trecho:'Rev. Atual: 00'}]};
 expect(preencherConferencia(x).revisao).toBe('000');expect(conferirRevisaoPreenchida(x,'000')).toEqual([]);
 expect(conferirRevisaoPreenchida(x,'001')).toHaveLength(1);
});
it('destino do anexo é preenchido apenas com candidato seguro único',()=>{
 const c={id:'rh',codigo:'POL-RH-001',titulo:'RH',criterios:['Código no nome','Título no conteúdo'],pontos:7,seguro:true};
 expect(preencherConferencia({...r,candidatos:[c]}).documento).toBe('rh');
 expect(preencherConferencia({...r,candidatos:[c,{...c,id:'outro'}]}).documento).toBe('');
 expect(preencherConferencia({...r,candidatos:[{...c,seguro:false}]}).documento).toBe('');
});
it('valores conflitantes continuam destacados apesar do preenchimento 001',()=>{
 const x={...r,fontes:['00','02'].map(valor=>({campo:'Revisão / versão',valor,fonte:'Cabeçalho do texto extraído',trecho:`Rev ${valor}`}))};
 expect(preencherConferencia(x).revisao).toBe('000');expect(conferirRevisaoPreenchida(x,'000')[0]).toContain('ambígua');
});
it('reavaliação mantém 000 e não confirma automaticamente',()=>{
 const x=reavaliarConferencia({...l,revisao:'000',documento:'',confirmado:false},r,{documento:false,revisao:false});
 expect(x.revisao).toBe('000');expect(x.confirmado).toBe(false);
});