import { describe, expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const url = process.env['VITE_SUPABASE_URL'], key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const sessionPath = process.env['CONTROLADORIA_INTEGRIDADE_SESSION'], id = process.env['CONTROLADORIA_INTEGRIDADE_IMPORTACAO'];
const restrito = process.env['CONTROLADORIA_INTEGRIDADE_RESTRITO'] === '1';
describe.skipIf(!url || !key || !sessionPath || !id)('Controladoria — proteção e consulta de integridade autenticadas', () => {
 const { session } = sessionPath ? JSON.parse(readFileSync(sessionPath, 'utf8')) : {};
 const db = createClient(url, key, { accessToken: async () => session.access_token, auth: { persistSession: false } });
 const anon = createClient(url, key, { auth: { persistSession: false } });
 test.skipIf(restrito)('consulta retorna eventos e comprovantes compatíveis, sem modificar dados', async () => {
  const antes = await db.from('ctrl_auditoria').select('*').eq('importacao_id', id); expect(antes.error).toBeNull();
  const q = await db.rpc('ctrl_consultar_integridade', { _importacao: id }); expect(q.error).toBeNull();
  expect(q.data.eventos).toBe(antes.data.length); expect(q.data.selos).toBe(antes.data.length);
  expect(q.data.problemas).toEqual([]); expect(q.data.baseAnterior).toBeGreaterThan(0);
  const depois = await db.from('ctrl_auditoria').select('*').eq('importacao_id', id); expect(depois.error).toBeNull(); expect(depois.data).toEqual(antes.data);
 });
 test.skipIf(restrito)('administrador do app não consegue alterar nem apagar auditoria ou comprovantes', async () => {
  const a = await db.from('ctrl_auditoria').select('*').eq('importacao_id', id).single(); expect(a.error).toBeNull();
  const selo = await db.from('ctrl_auditoria_selos').select('*').eq('auditoria_id', a.data.id).single(); expect(selo.error).toBeNull();
  const tentativas = [
   await db.from('ctrl_auditoria').update({ autor_nome: 'Tentativa não autorizada' }).eq('id', a.data.id).select('id'),
   await db.from('ctrl_auditoria').delete().eq('id', a.data.id).select('id'),
   await db.from('ctrl_auditoria_selos').update({ conteudo_hash: '0'.repeat(64) }).eq('auditoria_id', a.data.id).select('auditoria_id'),
   await db.from('ctrl_auditoria_selos').delete().eq('auditoria_id', a.data.id).select('auditoria_id'),
  ];
  for (const q of tentativas) expect(q.error !== null || q.data?.length === 0).toBe(true);
  const depois = await db.from('ctrl_auditoria').select('*').eq('id', a.data.id).single(); expect(depois.error).toBeNull(); expect(depois.data).toEqual(a.data);
  const seloDepois = await db.from('ctrl_auditoria_selos').select('*').eq('auditoria_id', a.data.id).single(); expect(seloDepois.error).toBeNull(); expect(seloDepois.data).toEqual(selo.data);
 });
 test('visitante anônimo não consulta diagnóstico nem comprovantes', async () => {
  expect((await anon.rpc('ctrl_consultar_integridade', { _importacao: id })).error).not.toBeNull();
  const q = await anon.from('ctrl_auditoria_selos').select('auditoria_id').eq('importacao_id', id); expect(q.error !== null || q.data?.length === 0).toBe(true);
 });
 test.skipIf(!restrito)('usuário de outra filial não consulta diagnóstico nem selos do contrato', async () => {
  expect((await db.rpc('ctrl_consultar_integridade', { _importacao: id })).error).not.toBeNull();
  const q = await db.from('ctrl_auditoria_selos').select('auditoria_id').eq('importacao_id', id); expect(q.error).toBeNull(); expect(q.data).toHaveLength(0);
 });
});