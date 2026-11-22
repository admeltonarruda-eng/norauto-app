import { expect,it } from 'vitest';
import { reavaliarConferencia,diferencasSugestao } from './conferencia-arquivo';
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