import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buscarTodas } from '@/lib/buscar-todas';
import { lerGrades,extrairLinhas,type Mapa } from './importacao';
import { candidatos,conferirDias,validarProposta,type EscalaPonto } from './regras';
import { contextoSchema,diaSchema,termoSchema,segmentoSchema } from './modelo';
import { somarDias } from '@/lib/escala';
const PRAZO_LINK_DIAS=7;
const hex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const uuid=z.uuid();
const mapaSchema=z.object({nome:z.number().int(),cpf:z.number().int(),matricula:z.number().int(),empresa:z.number().int(),contrato:z.number().int(),data:z.number().int(),batidas:z.array(z.number().int().nonnegative()).min(1).max(16)});
export const carregarPonto=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const db=context.supabase;
 const [colabResult,contratos,imps,terms,links]=await Promise.all([
 db.rpc('rh_ponto_colaboradores'),
 buscarTodas((a,b)=>db.from('contracts').select('id,numero_contrato').order('id').range(a,b)),
 buscarTodas((a,b)=>db.from('rh_ponto_importacoes').select('id,nome,inicio,fim,criado_em,dias,colaborador_id,hash').order('criado_em',{ascending:false}).range(a,b)),
 buscarTodas((a,b)=>db.from('rh_ponto_termos').select('id,importacao_id,colaborador_id,nome,data,motivo,original,proposta,criado_em,criado_por,assinado_em,cancelado_em,assinatura,assinante,hash,token,expira_em').order('criado_em',{ascending:false}).range(a,b)),
 buscarTodas((a,b)=>db.from('rh_ponto_vinculos').select('usuario_id,colaborador_id').order('usuario_id').range(a,b))]);
 if(colabResult.error)throw colabResult.error;const colaboradores=contextoSchema.shape.colaboradores.parse(colabResult.data);const permitidas=new Set(colaboradores.map(c=>c.id));
 return contextoSchema.parse({colaboradores:colaboradores.filter(c=>permitidas.has(c.id)),contratos,importacoes:imps,termos:terms.filter(t=>permitidas.has(t.colaborador_id)),vinculos:links.map(l=>({...l,nome:colaboradores.find(c=>c.id===l.colaborador_id)?.nome??'Colaborador'}))});
});
export const importarPonto=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({nome:z.string().max(255),base64:z.string().max(7000000),aba:z.string(),header:z.number().int().positive(),mapa:mapaSchema,inicio:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),fim:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),vinculos:z.record(z.string(),uuid),confirmado:z.literal(true)}).parse(x)).handler(async({data,context})=>{
 const bytes=Uint8Array.from(atob(data.base64),x=>x.charCodeAt(0));const grades=await lerGrades(bytes,data.nome);const g=grades.find(g=>g.aba===data.aba);if(!g)throw new Error('Aba indisponível.');
 const ls=extrairLinhas(g,data.header,data.mapa as Mapa);if(!ls.length||ls.some(l=>l.erros.length||l.data<data.inicio||l.data>data.fim))throw new Error('Corrija datas/horários inválidos ou fora do período antes de importar.');
 const db=context.supabase;
 const [pessoas,contratos,escalas,ajustes]=await Promise.all([
 buscarTodas((a,b)=>db.from('sgg_colaboradores').select('id,nome,cpf,matricula,empresa,contract_id').order('id').range(a,b)),
 buscarTodas((a,b)=>db.from('contracts').select('id,numero_contrato').order('id').range(a,b)),
 buscarTodas((a,b)=>db.from('escalas').select('*').eq('ativo',true).order('id').range(a,b)),
 buscarTodas((a,b)=>db.from('escala_ajustes').select('*').gte('data',data.inicio).lte('data',data.fim).order('id').range(a,b))]);
 const grupos=new Map<string,typeof ls>();
 for(const l of ls){const cs=candidatos(l,pessoas,contratos);const id=data.vinculos[String(l.linha)]??(cs.length===1?cs[0]?.id:null);if(!id||!pessoas.some(p=>p.id===id))throw new Error(`Linha ${l.linha}: confirme o colaborador.`);const r=await db.rpc('rh_folha_colaborador',{_colaborador:id,_acao:'editar'});if(r.error)throw r.error;if(!r.data)throw new Error('Sem permissão para importar o ponto deste colaborador.');grupos.set(id,[...(grupos.get(id)??[]),l]);}
 const es=z.array(z.object({id:uuid,colaborador_id:uuid.nullable(),ativo:z.boolean(),padrao:z.string(),data_base:z.string(),folgas_semana:z.array(z.number()),horarios:z.array(segmentoSchema),convencao_coletiva:z.boolean(),inicio:z.string().nullable(),fim:z.string().nullable()})).parse(escalas) satisfies EscalaPonto[];
 const aj=z.array(z.object({escala_id:uuid,data:z.string(),tipo:z.string(),observacao:z.string().nullable(),horarios:z.array(segmentoSchema).nullable()})).parse(ajustes);
 const hash=hex(await crypto.subtle.digest('SHA-256',bytes));
 const payload=[...grupos].map(([colaborador,linhas])=>{
  const completas=[...linhas];let n=0;
  for(let d=data.inicio;d<=data.fim;d=somarDias(d,1)){if(++n>62)throw new Error('Importe até 62 dias por vez.');if(!linhas.some(l=>l.data===d))completas.push({linha:0,nome:'',cpf:'',matricula:'',empresa:'',contrato:'',data:d,batidas:[],erros:['Dia ausente no arquivo; não comprova falta']});}
  return {colaborador,dias:conferirDias(completas.sort((a,b)=>a.data.localeCompare(b.data)),es,aj,colaborador)};
 });
 const r=await db.rpc('rh_ponto_importar',{_nome:data.nome,_hash:hash,_base64:data.base64,_inicio:data.inicio,_fim:data.fim,_mapa:JSON.parse(JSON.stringify({aba:data.aba,header:data.header,mapa:data.mapa,vinculos:data.vinculos})),_grupos:JSON.parse(JSON.stringify(payload))});if(r.error)throw r.error;return {colaboradores:grupos.size,linhas:ls.length};
});
export const criarTermo=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({importacao:uuid,data:z.string(),proposta:z.array(segmentoSchema).max(8),motivo:z.string().max(2000),confirmado:z.literal(true)}).parse(x)).handler(async({data,context})=>{
 const erros=validarProposta(data.proposta,data.motivo);if(erros.length)throw new Error(erros.join('; '));const {data:i,error}=await context.supabase.from('rh_ponto_importacoes').select('dias,colaborador_id').eq('id',data.importacao).single();if(error)throw error;
 const original=z.array(diaSchema).parse(i.dias).find(d=>d.data===data.data);if(!original)throw new Error('Dia indisponível.');
 const hash=await sha(JSON.stringify({colaborador:i.colaborador_id,original,proposta:data.proposta,motivo:data.motivo.trim()}));const r=await context.supabase.rpc('rh_ponto_criar_termo',{_importacao:data.importacao,_data:data.data,_proposta:JSON.parse(JSON.stringify(data.proposta)),_motivo:data.motivo,_hash:hash});if(r.error)throw new Error(/duplicate|unique/i.test(r.error.message)?'Já existe termo ativo para este dia; não será duplicado.':r.error.message);return r.data;
});
export const vincularPortal=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({usuario:uuid,colaborador:uuid,confirmado:z.literal(true)}).parse(x)).handler(async({data,context})=>{const r=await context.supabase.rpc('rh_ponto_vincular',{_usuario:data.usuario,_colaborador:data.colaborador});if(r.error)throw r.error;return {ok:true};});
export const contasPortal=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{const r=await context.supabase.rpc('tem_permissao',{_uid:context.userId,_modulo:'folha',_acao:'aprovar'});if(r.error||!r.data)throw new Error('Sem permissão.');return buscarTodas((a,b)=>context.supabase.from('profiles').select('id,full_name,email').order('full_name').range(a,b));});
export const linkTermo=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({id:uuid}).parse(x)).handler(async({data,context})=>{const token=hex(crypto.getRandomValues(new Uint8Array(32)).buffer);const expira=new Date(Date.now()+PRAZO_LINK_DIAS*864e5).toISOString();const r=await context.supabase.rpc('rh_ponto_link',{_id:data.id,_token:token,_expira:expira});if(r.error)throw r.error;return {token:r.data,expira};});
export const cancelarTermo=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({id:uuid,motivo:z.string().min(10).max(2000)}).parse(x)).handler(async({data,context})=>{const r=await context.supabase.rpc('rh_ponto_cancelar',{_id:data.id,_motivo:data.motivo});if(r.error)throw r.error;return {ok:true};});
export const meuPonto=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{const db=context.supabase;const l=await db.from('rh_ponto_vinculos').select('colaborador_id').eq('usuario_id',context.userId).maybeSingle();if(l.error)throw l.error;if(!l.data)return {vinculado:false as const,termos:[]};const rows=await buscarTodas((a,b)=>db.from('rh_ponto_termos').select('id,importacao_id,colaborador_id,nome,data,motivo,original,proposta,criado_em,criado_por,assinado_em,cancelado_em,assinatura,assinante,hash,expira_em').eq('colaborador_id',l.data?.colaborador_id??'').order('criado_em',{ascending:false}).range(a,b));return {vinculado:true as const,termos:rows.map(t=>termoSchema.parse({...t,token:null}))};});
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
export const lerTermoPublico=createServerFn({method:'POST'}).inputValidator(x=>z.object({token:tokenSchema}).parse(x)).handler(async({data})=>{const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const r=await db.from('rh_ponto_termos').select('id,importacao_id,colaborador_id,nome,data,motivo,original,proposta,criado_em,criado_por,assinado_em,cancelado_em,assinatura,assinante,hash,expira_em').eq('token',data.token).gt('expira_em',new Date().toISOString()).is('cancelado_em',null).maybeSingle();if(r.error)throw r.error;return r.data?termoSchema.parse({...r.data,token:null}):null;});
const sign=z.object({id:uuid.optional(),token:tokenSchema.optional(),assinatura:z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300000),aceite:z.literal(true)});
async function registrarAssinatura(data:z.infer<typeof sign>,usuario:string|null){
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');let q=db.from('rh_ponto_termos').select('*').is('cancelado_em',null).is('assinado_em',null);
 if(usuario&&data.id)q=q.eq('id',data.id);else if(data.token)q=q.eq('token',data.token).gt('expira_em',new Date().toISOString());else throw new Error('Assinatura inválida.');
 const r=await q.maybeSingle();if(r.error)throw r.error;if(!r.data)throw new Error('Termo assinado, cancelado ou link vencido.');
 if(usuario){const l=await db.from('rh_ponto_vinculos').select('colaborador_id').eq('usuario_id',usuario).eq('colaborador_id',r.data.colaborador_id).maybeSingle();if(l.error||!l.data)throw new Error('Este termo não pertence ao seu cadastro.');}
 const {getRequestIP,getRequestHeader}=await import('@tanstack/react-start/server');const agora=new Date().toISOString();
 let update=db.from('rh_ponto_termos').update({assinado_em:agora,assinante:r.data.nome,assinatura:data.assinatura,assinatura_hash:await sha(`${r.data.hash}|${data.assinatura}`),assinatura_usuario:usuario,ip:getRequestIP({xForwardedFor:true})??null,user_agent:(getRequestHeader('user-agent')??'').slice(0,300)}).eq('id',r.data.id).is('assinado_em',null).is('cancelado_em',null);if(!usuario&&data.token)update=update.eq('token',data.token).gt('expira_em',agora);const u=await update.select('id');if(u.error)throw u.error;if(!u.data.length)throw new Error('Termo já concluído.');return {ok:true};
}
export const assinarNoPortal=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>sign.extend({id:uuid}).parse(x)).handler(({data,context})=>registrarAssinatura(data,context.userId));
export const assinarPorLink=createServerFn({method:'POST'}).inputValidator(x=>sign.extend({token:tokenSchema}).parse(x)).handler(({data})=>registrarAssinatura(data,null));
export const historicoPonto=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({colaborador:uuid}).parse(x)).handler(({data,context})=>buscarTodas((a,b)=>context.supabase.from('rh_ponto_historico').select('*').eq('colaborador_id',data.colaborador).order('ocorrido_em',{ascending:false}).range(a,b)));

export const solicitarRevisao=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(x=>z.object({id:uuid,motivo:z.string().min(10).max(2000)}).parse(x)).handler(async({data,context})=>{const r=await context.supabase.rpc('rh_ponto_solicitar_revisao',{_termo:data.id,_motivo:data.motivo});if(r.error)throw r.error;return {ok:true};});
