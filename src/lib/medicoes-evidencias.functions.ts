import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buscarTodas } from '@/lib/buscar-todas';
export const fontesMedicao = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator(x=>z.object({medicao:z.uuid(),comparada:z.uuid().nullable()}).parse(x))
 .handler(async({data,context})=>{
  const db=context.supabase;
  const atual=await db.from('measurements').select('*').eq('id',data.medicao).single();
  if(atual.error)throw new Error('Medição não acessível.');
  const contract=atual.data.contract_id;
  const [contrato,comparada,docs,reviews,itens,qqp,historico,candidatas,documentos,decisoes]=await Promise.all([
   db.from('contracts').select('id,numero_contrato').eq('id',contract).single(),
   data.comparada?db.from('measurements').select('*').eq('id',data.comparada).eq('contract_id',contract).single():Promise.resolve({data:null,error:null}),
   buscarTodas((de,ate)=>db.from('medicao_documentos').select('*').eq('measurement_id',data.medicao).order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('bm_ai_reviews').select('*').eq('measurement_id',data.medicao).order('created_at').order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('measurement_items').select('*').eq('measurement_id',data.medicao).order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('qqp_items').select('*').eq('contract_id',contract).order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('measurement_status_history').select('*').eq('measurement_id',data.medicao).order('changed_at').order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('measurements').select('id,competencia,periodo_inicio,periodo_fim').eq('contract_id',contract).neq('id',data.medicao).order('periodo_inicio',{ascending:false}).order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('contrato_documentos').select('id,tipo,aditivo_numero,versao,titulo').eq('contract_id',contract).order('id').range(de,ate)),
   buscarTodas((de,ate)=>db.from('contrato_documento_decisoes').select('documento_id,status,vigencia_inicio,decidido_em').eq('contract_id',contract).order('id').range(de,ate)),
  ]);
  if(contrato.error||comparada.error)throw new Error('Não foi possível consultar o contrato ou a medição comparada.');
  return {atual:atual.data,contrato:contrato.data,comparada:comparada.data,docs,reviews,itens,qqp,historico,candidatas,documentos,decisoes};
 });