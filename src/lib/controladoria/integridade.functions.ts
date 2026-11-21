import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { integridadeSchema } from './integridade';

export const consultarIntegridadeControladoria = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ id: z.uuid() }).parse(input))
 .handler(async ({ data, context }) => {
  const q = await context.supabase.rpc('ctrl_consultar_integridade', { _importacao: data.id });
  if (q.error) throw new Error('Não foi possível conferir a integridade do histórico.');
  const parsed = integridadeSchema.safeParse(q.data);
  if (!parsed.success) throw new Error('A conferência do histórico está indisponível. Tente novamente.');
  return parsed.data;
 });