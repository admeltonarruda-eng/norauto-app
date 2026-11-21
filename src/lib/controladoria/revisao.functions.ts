import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { pedidoRevisaoSchema } from './revisao';
import { workbookSchema, moduloSchema } from './modelo';
import { alertasWorkbook } from './leitura';

export const consultarRevisoes = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ id: z.uuid() }).parse(input))
 .handler(async ({ data, context }) => {
  const original = await context.supabase.from('ctrl_importacoes').select('id').eq('id', data.id).maybeSingle();
  if (original.error || !original.data) throw new Error('Importação indisponível.');
  const rows = [];
  for (let start = 0; ; start += 500) {
   const q = await context.supabase.from('ctrl_revisoes').select('*').eq('importacao_id', data.id).order('registrado_em', { ascending: false }).order('id').range(start, start + 499);
   if (q.error) throw new Error('Não foi possível consultar as revisões.');
   rows.push(...(q.data ?? []));
   if ((q.data?.length ?? 0) < 500) break;
  }
  return rows;
 });
export const registrarRevisao = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => pedidoRevisaoSchema.parse(input))
 .handler(async ({ data, context }) => {
  const q = await context.supabase.from('ctrl_importacoes').select('workbook,modulo').eq('id', data.importacaoId).maybeSingle();
  if (q.error || !q.data) throw new Error('Importação indisponível.');
  const alertas = alertasWorkbook(workbookSchema.parse(q.data.workbook), moduloSchema.parse(q.data.modulo));
  if (!alertas.some(a => a.id === data.alertaId)) throw new Error('Apontamento indisponível.');
  const result = await context.supabase.rpc('ctrl_registrar_revisao', { _importacao: data.importacaoId, _alerta: data.alertaId, _status: data.status, _responsavel: data.responsavel, _justificativa: data.justificativa, _versao: data.versao });
  if (result.error) throw new Error('Não foi possível registrar a decisão. Recarregue e confira suas permissões.');
  return { id: result.data };
 });