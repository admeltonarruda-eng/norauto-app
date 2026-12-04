import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const src=readFileSync(new URL('../src/lib/inativar-veiculo.ts',import.meta.url),'utf8');
const {inativarVeiculo}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(src)).toString('base64'));
function cliente(result){const calls=[];const b={from:x=>(calls.push(['from',x]),b),update:x=>(calls.push(['update',x]),b),eq:(...x)=>(calls.push(['eq',...x]),b),select:x=>(calls.push(['select',x]),b),single:async()=>result};return {b,calls};}
test('inativação altera só ativo, exige ID e confirma retorno sem deletar histórico',async()=>{
 const {b,calls}=cliente({data:{id:'v1',ativo:false},error:null});await inativarVeiculo(b,'v1');
 assert.deepEqual(calls,[['from','manut_veiculos'],['update',{ativo:false}],['eq','id','v1'],['eq','ativo',true],['select','id,ativo']]);
});
test('recusa RLS/erro, zero linhas e resposta não confirmada sem sucesso falso',async()=>{
 for(const r of [{error:{message:'recusado'},data:null},{error:null,data:null},{error:null,data:{id:'outro',ativo:false}},{error:null,data:{id:'v1',ativo:true}}])await assert.rejects(inativarVeiculo(cliente(r).b,'v1'));
});
test('ID vazio não envia gravação',async()=>{const {b,calls}=cliente({});await assert.rejects(inativarVeiculo(b,' '));assert.equal(calls.length,0);});
test('tela protege ação e confirma placa; invalida disponibilidade e ociosidade',()=>{
 const ui=readFileSync(new URL('../src/routes/_app/operacoes/veiculos-disponiveis.tsx',import.meta.url),'utf8');
 for(const x of ['pode("frota", "editar")','["admin", "gestor", "gerente_geral"]','await confirmar(`Inativar o veículo ${v.placa}?','contexto.current.uid !== uid','invalidarVeiculos(qc)','["operacoes-ociosidade"]','{podeInativar && <TableCell'])assert.ok(ui.includes(x),x);
});
