import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { importacaoSchema, moduloSchema, workbookSchema, mapeamentoSchema } from './modelo';
import { lerWorkbook, validarMapeamento } from './leitura';
import type { SupabaseClient } from '@supabase/supabase-js';

async function verificar(db: SupabaseClient, uid: string, modulo: string, acao: string) {
  const {data,error}=await db.rpc('tem_permissao',{_uid:uid,_modulo:`controladoria_${modulo}`,_acao:acao});
  if(error || data!==true) throw new Error('Você não tem permissão para esta ação na Controladoria.');
}
export const carregarControladoria = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({modulo:moduloSchema}).parse(input))
 .handler(async({data,context})=>{
  const db=context.supabase;
  await verificar(db,context.userId,data.modulo,'ver');
  const imports=[];
  for(let start=0;;start+=500){
   const q=await db.from('ctrl_importacoes').select('id,modulo,contract_id,ano,nome_arquivo,importado_em,importado_por,observacoes').eq('modulo',data.modulo).order('importado_em',{ascending:false}).order('id').range(start,start+499);
   if(q.error)throw new Error('Não foi possível consultar as importações.');
   imports.push(...(q.data??[]));if((q.data?.length??0)<500)break;
  }
  const contracts=[];
  for(let start=0;;start+=500){
   const q=await db.from('contracts').select('id,contratada,cnpj,filial_id').order('id').range(start,start+499);
   if(q.error)throw new Error('Não foi possível consultar os contratos autorizados.');
   contracts.push(...(q.data??[]));if((q.data?.length??0)<500)break;
  }
  return {importacoes:imports,contratos:contracts};
 });
export const consultarImportacao = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({id:z.uuid()}).parse(input))
 .handler(async({data,context})=>{
  const q=await context.supabase.from('ctrl_importacoes').select('id,modulo,contract_id,ano,nome_arquivo,importado_em,importado_por,observacoes,workbook,mapeamento').eq('id',data.id).maybeSingle();
  if(q.error || !q.data)throw new Error('Importação indisponível ou sem permissão de acesso.');
  return {...q.data,workbook:workbookSchema.parse(q.data.workbook),mapeamento:mapeamentoSchema.parse(q.data.mapeamento)};
 });
export const importarControladoria = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>importacaoSchema.parse(input))
 .handler(async({data,context})=>{
  const db=context.supabase;
  await verificar(db,context.userId,data.modulo,'ver');
  await verificar(db,context.userId,data.modulo,'editar');
  const c=await db.from('contracts').select('id,filial_id').eq('id',data.contratoId).maybeSingle();
  if(c.error || !c.data?.filial_id)throw new Error('Contrato indisponível ou sem filial autorizada.');
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(data.base64))throw new Error('O arquivo recebido não é válido.');
  const bytes=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));
  const digest=await crypto.subtle.digest('SHA-256',Uint8Array.from(bytes).buffer);
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  const existing=await db.from('ctrl_importacoes').select('id').eq('contract_id',data.contratoId).eq('modulo',data.modulo).eq('arquivo_hash',hash).maybeSingle();
  if(existing.error)throw new Error('Não foi possível verificar a duplicidade.');
  if(existing.data)return {id:existing.data.id,duplicada:true};
  const workbook=await lerWorkbook(bytes);
  validarMapeamento(workbook,data.mapeamento,data.modulo);
  const q=await db.from('ctrl_importacoes').insert({modulo:data.modulo,contract_id:data.contratoId,filial_id:c.data.filial_id,ano:data.ano,nome_arquivo:data.nome,arquivo_hash:hash,arquivo_base64:data.base64,workbook,mapeamento:data.mapeamento,observacoes:data.observacoes,importado_por:context.userId}).select('id').single();
  if(q.error){
    if(q.error.code==='23505'){
      const repeated=await db.from('ctrl_importacoes').select('id').eq('contract_id',data.contratoId).eq('modulo',data.modulo).eq('arquivo_hash',hash).maybeSingle();
      if(repeated.data)return {id:repeated.data.id,duplicada:true};
    }
    throw new Error('Não foi possível salvar a importação. Confira suas permissões e tente novamente.');
  }
  return {id:q.data.id,duplicada:false};
 });
export const baixarOriginalControladoria = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({id:z.uuid()}).parse(input))
 .handler(async({data,context})=>{
  const q=await context.supabase.from('ctrl_importacoes').select('nome_arquivo,arquivo_base64').eq('id',data.id).maybeSingle();
  if(q.error || !q.data)throw new Error('Arquivo indisponível ou sem permissão.');
  const registro=await context.supabase.rpc('ctrl_registrar_exportacao',{_importacao:data.id,_evento:crypto.randomUUID(),_formato:'original',_origem:'arquivo-original',_quantidade:1,_titulo:q.data.nome_arquivo});
  if(registro.error)throw new Error('Não foi possível registrar a disponibilização do arquivo.');
  return q.data;
 });
