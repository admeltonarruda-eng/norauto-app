import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
export const CATEGORIAS = { cargos: 'Descrição dos cargos', objetivos: 'Objetivos estratégicos', politicas: 'Políticas', procedimentos: 'Procedimentos (POP)', manuais: 'Manuais', registros: 'Registros e pesquisas' } as const;
export const categoriaSchema = z.enum(['cargos', 'objetivos', 'politicas', 'procedimentos', 'manuais', 'registros']);
export type Categoria = z.infer<typeof categoriaSchema>;
export type Documento = Database['public']['Tables']['sgq_documentos']['Row'];
export type Versao = Omit<Database['public']['Tables']['sgq_versoes']['Row'], 'texto'>;
export type Decisao = Database['public']['Tables']['sgq_decisoes']['Row'];
export type Relacao = Database['public']['Tables']['sgq_relacoes']['Row'];
export type Auditoria = Database['public']['Tables']['sgq_auditoria']['Row'];
const doc = z.object({ id: z.string(), codigo: z.string().nullable(), titulo: z.string(), categoria: categoriaSchema, filial_id: z.string().nullable(), importacao_id: z.string().nullable(), linha_fonte: z.number().nullable(), versao_fonte: z.string().nullable(), metadados: z.json(), criado_por: z.string().nullable(), criado_em: z.string() });
const versao = z.object({ id: z.string(), documento_id: z.string(), numero: z.number(), revisao: z.string(), arquivo_path: z.string(), arquivo_nome: z.string(), sha256: z.string(), observacao: z.string(), enviado_por: z.string(), enviado_em: z.string() });
const decisao = z.object({ id: z.string(), versao_id: z.string(), decisao: z.string(), observacao: z.string(), vigencia: z.string().nullable(), responsavel_id: z.string(), decidido_em: z.string() });
const relacao = z.object({ id: z.string(), origem_id: z.string(), destino_id: z.string(), descricao: z.string(), criado_por: z.string(), criado_em: z.string() });
export const painelSchema = z.object({ documentos: z.array(doc), versoes: z.array(versao), decisoes: z.array(decisao), relacoes: z.array(relacao), importacoes: z.array(z.object({ id: z.string(), nome_arquivo: z.string(), sha256: z.string(), importado_por: z.string().nullable(), criado_em: z.string() })) });
export type Painel = z.infer<typeof painelSchema>;
export function metadado(d: Documento, campo: string): string {
  const m = d.metadados;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return '—';
  const v = m[campo];
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '—';
}