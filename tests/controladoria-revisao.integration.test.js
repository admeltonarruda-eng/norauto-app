import { describe, expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const url = process.env['VITE_SUPABASE_URL'], key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const session = process.env['LOVABLE_BROWSER_SUPABASE_SESSION_JSON'];
const fixturePath = process.env['CONTROLADORIA_TESTE_FIXTURE'];
const enabled = Boolean(url && key && session && fixturePath);
describe.skipIf(!enabled)('Controladoria — decisões reais em importação temporária', () => {
 const token = session ? JSON.parse(session).access_token : '';
 const db = createClient(url, key, { accessToken: async () => token, auth: { persistSession: false } });
 const anon = createClient(url, key, { auth: { persistSession: false } });
 const fixture = fixturePath ? JSON.parse(readFileSync(fixturePath, 'utf8')) : {};
 const args = { _importacao: fixture.id, _alerta: 'Dados:A3', _status: 'em_revisao', _responsavel: 'Equipe de teste', _justificativa: 'Verificação automatizada, sem validar dados reais', _versao: 0 };
 test('registra responsável, justificativa, autor e status por apontamento', async () => {
  const result = await db.rpc('ctrl_registrar_revisao', args); expect(result.error).toBeNull();
  const q = await db.from('ctrl_revisoes').select('*').eq('id', result.data).single();
  expect(q.error).toBeNull(); expect(q.data.responsavel).toBe('Equipe de teste'); expect(q.data.justificativa).toBe(args._justificativa); expect(q.data.status).toBe('em_revisao'); expect(q.data.autor_id).toBe(JSON.parse(session).user.id); expect(q.data.autor_nome.length).toBeGreaterThan(0);
 });
 test('aprova e preserva o evento anterior', async () => {
  const q = await db.rpc('ctrl_registrar_revisao', { ...args, _status: 'aprovado', _versao: 1 }); expect(q.error).toBeNull();
  const rows = await db.from('ctrl_revisoes').select('status,versao').eq('importacao_id', fixture.id).order('versao'); expect(rows.data).toEqual([{ status: 'em_revisao', versao: 1 }, { status: 'aprovado', versao: 2 }]);
 });
 test('impede decisão sobre versão desatualizada', async () => expect((await db.rpc('ctrl_registrar_revisao', args)).error).not.toBeNull());
 test('rejeita justificativa vazia', async () => expect((await db.rpc('ctrl_registrar_revisao', { ...args, _versao: 2, _justificativa: ' ' })).error).not.toBeNull());
 test('rejeita apontamento inventado', async () => expect((await db.rpc('ctrl_registrar_revisao', { ...args, _alerta: 'Dados:Z999', _versao: 0 })).error).not.toBeNull());
 test('anônimo não pode decidir', async () => expect((await anon.rpc('ctrl_registrar_revisao', args)).error).not.toBeNull());
 test('bloqueia inclusão direta fora da função de revisão', async () => expect((await db.from('ctrl_revisoes').insert({ importacao_id: fixture.id, alerta_id: 'Dados:A3', versao: 99, status: 'aprovado', responsavel: 'Teste', justificativa: 'Teste', autor_id: JSON.parse(session).user.id, autor_nome: 'Forjado' })).error).not.toBeNull());
 test('aprovação não modifica snapshot, hash nem divisão por zero', async () => {
  const q = await db.from('ctrl_importacoes').select('workbook,arquivo_hash').eq('id', fixture.id).single(); expect(q.error).toBeNull(); expect(q.data.arquivo_hash).toBe(fixture.hash); expect(q.data.workbook.abas[0].celulas.find(c => c.endereco === 'A3').erro).toBe('#DIV/0!');
 });
});