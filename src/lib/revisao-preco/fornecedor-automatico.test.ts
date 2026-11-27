import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResultadoFornecedor } from './fornecedor.functions';
import type { ExistenteFornecedor } from './fornecedor';

const estado = vi.hoisted(() => ({existentes:[] as ExistenteFornecedor[],decisao:'aprovado',duro:false,gravacoes:0,auditorias:[] as Record<string,unknown>[]}));
vi.mock('@tanstack/react-start', () => ({createServerFn:() => {
  let validar = (x:unknown) => x;
  const builder = {middleware:() => builder,inputValidator:(fn:(x:unknown)=>unknown) => {validar=fn;return builder;},handler:(fn:(x:unknown)=>unknown) => (payload:{data:unknown;context:unknown}) => fn({...payload,data:validar(payload.data)})};
  return builder;
}}));
vi.mock('@/integrations/supabase/auth-middleware', () => ({requireSupabaseAuth:{}}));
vi.mock('@/lib/buscar-todas', () => ({buscarTodas:async (fn:(de:number,ate:number)=>{tabela:string}) => {
  const q = fn(0,999);
  if (q.tabela==='manut_veiculos') return [{id:'00000000-0000-4000-8000-000000000001',placa:'TVS4I70',filial_id:'00000000-0000-4000-8000-000000000002'}];
  if (q.tabela==='frota_postos') return [{id:'00000000-0000-4000-8000-000000000003',nome:'ALIANCA',cnpj:null,filial_id:'00000000-0000-4000-8000-000000000002'}];
  if (q.tabela==='produto_classificacoes') return [];
  return estado.existentes;
}}));
vi.mock('./lancamento-dados.server', () => ({
  previa:async () => ({r:{decisao:estado.decisao,score:0,achados:estado.duro ? [{bloqueio_duro:true,mensagem:'Bloqueado'}] : []}}),
  gravarLancamento:async () => {
    estado.gravacoes++;
    estado.existentes.push(existente());
    return {abastecimento_id:'00000000-0000-4000-8000-000000000004',decisao:estado.decisao,score:0,avisos:[]};
  },
}));
import { importarFornecedorAutomatico } from './fornecedor.functions';
function existente():ExistenteFornecedor {
  return {id:'00000000-0000-4000-8000-000000000004',placa:'TVS4I70',data:'2026-11-05',filial_id:'00000000-0000-4000-8000-000000000002',litros:100,valor_total:719,km:54373,combustivel:'Diesel S10',motorista:'ANDERSON',posto_id:'00000000-0000-4000-8000-000000000003',nf_numero:'318644',veiculo_id:'00000000-0000-4000-8000-000000000001',validado_fornecedor_em:null,fatura_id:null};
}
const linha = {linha:2,data:'2026-11-05',hora:'10:30',placa:'TVS4I70',motorista:'ANDERSON',posto:'ALIANCA',produto:'Diesel S10',litros:100,preco_litro:7.19,valor_total:719,desconto:0,tipo:'completo',forma_pagamento:null,km:54373,horimetro:null,nota_serie:null,nf_numero:'318644',chave_acesso:null,observacao:null,original:['fonte'],produto_original:'Diesel S10',nf_fechamento:null};
const sb = {
  from:(tabela:string) => {
    const q:Record<string,unknown> = {tabela};
    for (const nome of ['select','in','eq','gte','lte','order','range']) q[nome]=() => q;
    return q;
  },
  rpc:async (_nome:string,args:Record<string,unknown>) => {estado.auditorias.push(args);return {error:null};},
};
const executar = importarFornecedorAutomatico as unknown as (payload:{data:unknown;context:unknown}) => Promise<ResultadoFornecedor[]>;
const chamar = (linhas:unknown[]= [linha]) => executar({data:{filial_id:null,linhas,arquivo:'teste.csv',hash:'a'.repeat(64)},context:{supabase:sb,userId:'00000000-0000-4000-8000-000000000005'}});
beforeEach(() => {estado.existentes=[];estado.decisao='aprovado';estado.duro=false;estado.gravacoes=0;estado.auditorias=[];});
describe('gravação automática com conferência no servidor', () => {
  it('grava um lançamento seguro e preserva placa e origem na auditoria', async () => {
    const resultado = await chamar();
    expect(estado.gravacoes).toBe(1); expect(resultado[0]?.situacao).toBe('aprovada');
    expect(estado.auditorias[0]?.['_dados']).toMatchObject({placa:'TVS4I70',litros:100,valor_total:719});
    expect(estado.auditorias[0]?.['_fonte']).toMatchObject({arquivo:'teste.csv',original:['fonte']});
  });
  it('não duplica linhas iguais dentro da mesma chamada', async () => {
    const r = await chamar([linha,{...linha,linha:3}]);
    expect(estado.gravacoes).toBe(1); expect(r.map(x => x.acao)).toEqual(['novo','existente']);
  });
  it('deixa desvio de avaliação pendente sem gravar', async () => {
    estado.decisao='retido'; const r = await chamar();
    expect(estado.gravacoes).toBe(0); expect(estado.auditorias).toHaveLength(0); expect(r[0]?.situacao).toBe('retida');
  });
  it('bloqueio duro nunca é gravado automaticamente', async () => {
    estado.duro=true; await chamar(); expect(estado.gravacoes).toBe(0);
  });
  it('completa campo vazio pelo mesmo caminho auditado sem criar registro', async () => {
    estado.existentes=[{...existente(),motorista:null}]; await chamar();
    expect(estado.gravacoes).toBe(0); expect(estado.auditorias[0]?.['_completar']).toBe(true);
  });
  it('registro validado permanece intacto, sem complementos', async () => {
    estado.existentes=[{...existente(),motorista:null,validado_fornecedor_em:'2026-11-26T10:00:00Z'}]; await chamar();
    expect(estado.gravacoes).toBe(0); expect(estado.auditorias[0]?.['_completar']).toBe(false);
  });
});