import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buscarTodas } from '@/lib/buscar-todas';
export const fontesAtalhosSgq = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(x => z.object({ documento: z.uuid(), versoes: z.array(z.uuid()).max(2) }).parse(x))
 .handler(async ({ data, context }) => {
  const db = context.supabase;
  const doc = await db.from('sgq_documentos').select('id').eq('id',data.documento).single();
  if (doc.error) throw new Error('Documento não acessível.');
  const versoes = data.versoes.length ? await db.from('sgq_versoes').select('id,arquivo_nome,revisao,numero,texto,sha256').eq('documento_id',data.documento).in('id',data.versoes) : { data: [], error: null };
  if (versoes.error) throw new Error('Não foi possível consultar o conteúdo das versões.');
  if (versoes.data.length !== new Set(data.versoes).size) throw new Error('Uma versão não pertence ao documento ou não está acessível.');
  const historico = await buscarTodas((de,ate) => db.from('sgq_auditoria').select('*').eq('documento_id',data.documento).order('ocorrido_em').order('id').range(de,ate));
  return { versoes: versoes.data, historico };
 });