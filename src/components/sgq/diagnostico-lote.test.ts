import { describe,it,expect } from 'vitest';
import { diagnosticarLote } from './diagnostico-lote';
describe('diagnóstico do lote sem mudar liberação',()=>{
 it('contabiliza 31 arquivos pendentes sem confundir reconhecimento com recebimento',()=>{
  const d=diagnosticarLote(Array.from({length:31},()=>({salvo:false,erro:'',pronto:false,faltas:['marcar a conferência']})));
  expect([d.total,d.recebidos,d.prontos,d.pendentes,d.falhas]).toEqual([31,0,0,31,0]);
  expect(d.motivos).toEqual([{motivo:'marcar a conferência',quantidade:31}]);
 });
 it('separa recebidos, falhas, prontos e pendentes sem dupla contagem',()=>{
  const d=diagnosticarLote([
   {salvo:true,erro:'',pronto:false,faltas:[]},
   {salvo:false,erro:'Leitura falhou',pronto:false,faltas:[]},
   {salvo:false,erro:'',pronto:true,faltas:[]},
   {salvo:false,erro:'',pronto:false,faltas:['escolher o documento de destino','marcar a conferência','marcar a conferência']},
  ]);
  expect([d.total,d.recebidos,d.falhas,d.prontos,d.pendentes]).toEqual([4,1,1,1,1]);
  expect(d.motivos).toEqual([{motivo:'escolher o documento de destino',quantidade:1},{motivo:'marcar a conferência',quantidade:1}]);
 });
 it('não inventa indicadores para um lote vazio',()=>{
  expect(diagnosticarLote([])).toEqual({total:0,recebidos:0,falhas:0,prontos:0,pendentes:0,motivos:[]});
 });
});