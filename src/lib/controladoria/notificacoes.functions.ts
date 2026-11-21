import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { exportacaoControladoriaSchema } from './notificacoes';

export const registrarExportacaoControladoria = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => exportacaoControladoriaSchema.parse(input))
 .handler(async ({ data, context }) => {
  const q = await context.supabase.rpc('ctrl_registrar_exportacao', { _importacao: data.id, _evento: data.evento, _formato: data.formato, _origem: data.origem, _quantidade: data.quantidade, _titulo: data.titulo });
  if (q.error) throw new Error('Não foi possível registrar a exportação na Controladoria.');
  return { registrado: true };
 });