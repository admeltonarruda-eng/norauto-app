import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buscarTodas } from '@/lib/buscar-todas';
import { categoriaSchema,painelSchema } from './modelo';
const uuid=z.uuid();
export const carregarSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const q=await context.supabase.rpc('sgq_listar'); if(q.error) throw new Error(q.error.message); return painelSchema.parse(q.data);
});
export const importarListaSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((x)=>z.object({nome:z.string().max(255).regex(/\.xlsx$/i),base64:z.string().min(1).max(7_000_000)}).parse(x))
 .handler(async({data,context})=>{
  const { lerLista }=await import('./leitura'); const bytes=Uint8Array.from(atob(data.base64),x=>x.charCodeAt(0));
  const linhas=await lerLista(bytes); const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const q=await context.supabase.rpc('sgq_importar',{_nome:data.nome,_sha:hash,_base64:data.base64,_linhas:JSON.parse(JSON.stringify(linhas))});
  if(q.error) throw new Error(q.error.message); return {cadastrados:q.data,total:linhas.length};
 });
export const criarDocumentoSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({titulo:z.string().min(3).max(500),codigo:z.string().max(200),categoria:categoriaSchema}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.rpc('sgq_criar',{_titulo:data.titulo,_codigo:data.codigo,_categoria:data.categoria});if(q.error)throw new Error(q.error.message);return q.data;});
export const registrarVersaoSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({documento:uuid,revisao:z.string().min(1).max(100),path:z.string().max(1000),nome:z.string().max(255),sha:z.string().regex(/^[a-f0-9]{64}$/),texto:z.string().max(200000),observacao:z.string().max(5000)}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.rpc('sgq_enviar',{_documento:data.documento,_revisao:data.revisao,_path:data.path,_nome:data.nome,_sha:data.sha,_texto:data.texto,_observacao:data.observacao});if(q.error)throw new Error(q.error.message);return q.data;});
export const decidirSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({versao:uuid,decisao:z.enum(['em_revisao','aprovado','rejeitado','obsoleto']),observacao:z.string().min(3).max(5000),vigencia:z.string().nullable()}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.rpc('sgq_decidir',{_versao:data.versao,_decisao:data.decisao,_observacao:data.observacao,...(data.vigencia?{_vigencia:data.vigencia}:{})});if(q.error)throw new Error(q.error.message);return q.data;});
export const relacionarSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({origem:uuid,destino:uuid,descricao:z.string().min(3).max(1000)}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.rpc('sgq_relacionar',{_origem:data.origem,_destino:data.destino,_descricao:data.descricao});if(q.error)throw new Error(q.error.message);return q.data;});
export const abrirArquivoSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({versao:uuid}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.rpc('sgq_registrar_acesso',{_versao:data.versao});if(q.error)throw new Error(q.error.message);const url=await context.supabase.storage.from('sgq-documentos').createSignedUrl(q.data,300);if(url.error)throw new Error(url.error.message);return url.data.signedUrl;});
export const historicoSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({documento:uuid}).parse(x)).handler(async({data,context})=>buscarTodas((de,ate)=>context.supabase.from('sgq_auditoria').select('*').eq('documento_id',data.documento).order('ocorrido_em',{ascending:false}).range(de,ate)));
export const originalListaSgq=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x)=>z.object({id:uuid}).parse(x)).handler(async({data,context})=>{const q=await context.supabase.from('sgq_importacoes').select('nome_arquivo,arquivo_base64').eq('id',data.id).single();if(q.error)throw new Error(q.error.message);return q.data;});