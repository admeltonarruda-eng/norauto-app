import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
export const consultarAuditoriaControladoria = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ id: z.uuid() }).parse(input))
 .handler(async ({ data, context }) => {
  const rows = [];
  for (let start = 0; ; start += 500) {
   const q = await context.supabase.from('ctrl_auditoria').select('*').eq('importacao_id', data.id).order('ocorreu_em', { ascending: false }).order('id').range(start, start + 499);
   if (q.error) throw new Error('Não foi possível consultar a auditoria da Controladoria.');
   rows.push(...(q.data ?? [])); if ((q.data?.length ?? 0) < 500) break;
  }
  return rows;
 });