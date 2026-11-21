import { describe, expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const url = process.env['VITE_SUPABASE_URL'], key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const session = process.env['LOVABLE_BROWSER_SUPABASE_SESSION_JSON'], fixturePath = process.env['CONTROLADORIA_TESTE_FIXTURE'];
describe.skipIf(!url || !key || !session || !fixturePath)('Controladoria — auditoria real de importação temporária', () => {
 const s = session ? JSON.parse(session) : {}; const fixture = fixturePath ? JSON.parse(readFileSync(fixturePath, 'utf8')) : {};
 const db = createClient(url, key, { accessToken: async () => s.access_token, auth: { persistSession: false } });
 const anon = createClient(url, key, { auth: { persistSession: false } });
 const args = { _importacao: fixture.id, _alerta: 'Dados:A3', _status: 'em_revisao', _responsavel: 'Equipe de auditoria', _justificativa: 'Teste de trilha, sem validar dados reais', _versao: 0 };
 test('importação registra automaticamente autor, arquivo e data', async () => {
  const q = await db.from('ctrl_auditoria').select('*').eq('importacao_id', fixture.id).eq('acao', 'importado').single(); expect(q.error).toBeNull(); expect(q.data.autor_id).toBe(s.user.id); expect(q.data.nome_arquivo).toBe('TESTE-REVISAO-TEMPORARIO.xlsx'); expect(q.data.historico_recuperado).toBe(false); expect(Date.parse(q.data.ocorreu_em)).toBeGreaterThan(Date.now() - 3600000); expect(q.data.depois.arquivo_hash).toBe(fixture.hash); expect(q.data.depois).not.toHaveProperty('arquivo_base64'); expect(q.data.depois).not.toHaveProperty('workbook');
 });
 test('revisão e aprovação registram autor e estado antes/depois', async () => {
  expect((await db.rpc('ctrl_registrar_revisao', args)).error).toBeNull();
  expect((await db.rpc('ctrl_registrar_revisao', { ...args, _status: 'aprovado', _versao: 1 })).error).toBeNull();
  const q = await db.from('ctrl_auditoria').select('*').eq('importacao_id', fixture.id).eq('acao', 'aprovado').single(); expect(q.error).toBeNull(); expect(q.data.autor_id).toBe(s.user.id); expect(q.data.antes.status).toBe('em_revisao'); expect(q.data.depois.status).toBe('aprovado'); expect(q.data.depois.responsavel).toBe('Equipe de auditoria'); expect(q.data.depois.justificativa).toBe(args._justificativa); expect(q.data.alerta_id).toBe('Dados:A3');
 });
 test('usuário não pode adulterar a trilha', async () => {
  const antes = await db.from('ctrl_auditoria').select('id,autor_nome').eq('importacao_id', fixture.id).order('id'); expect(antes.error).toBeNull(); expect(antes.data.length).toBe(3);
  await db.from('ctrl_auditoria').update({ autor_nome: 'Forjado' }).eq('importacao_id', fixture.id);
  const depois = await db.from('ctrl_auditoria').select('id,autor_nome').eq('importacao_id', fixture.id).order('id'); expect(depois.error).toBeNull(); expect(depois.data).toEqual(antes.data);
 });
 test('usuário não pode apagar a trilha', async () => {
  const antes = await db.from('ctrl_auditoria').select('id').eq('importacao_id', fixture.id).order('id'); expect(antes.error).toBeNull(); expect(antes.data.length).toBe(3);
  await db.from('ctrl_auditoria').delete().eq('importacao_id', fixture.id);
  const depois = await db.from('ctrl_auditoria').select('id').eq('importacao_id', fixture.id).order('id'); expect(depois.error).toBeNull(); expect(depois.data).toEqual(antes.data);
 });
 test('anônimo não pode consultar a auditoria', async () => {
  const q = await anon.from('ctrl_auditoria').select('id').eq('importacao_id', fixture.id); expect(q.error !== null || q.data?.length === 0).toBe(true);
 });
 test('permissão de auditoria não libera alteração dos dados importados', async () => {
  await db.from('ctrl_importacoes').update({ observacoes: 'Tentativa bloqueada' }).eq('id', fixture.id);
  const q = await db.from('ctrl_importacoes').select('arquivo_hash,workbook,observacoes').eq('id', fixture.id).single(); expect(q.error).toBeNull(); expect(q.data.observacoes).toBe('Teste temporário de revisão; remover ao concluir.'); expect(q.data.arquivo_hash).toBe(fixture.hash); expect(q.data.workbook.abas[0].celulas.find(c => c.endereco === 'A3').erro).toBe('#DIV/0!');
 });
 test.skipIf(process.env['CONTROLADORIA_TESTE_ALTERACAO'] !== '1')('alteração técnica registra antes/depois sem inventar usuário humano', async () => {
  const q = await db.from('ctrl_auditoria').select('*').eq('importacao_id', fixture.id).eq('acao', 'alterado').single();
  expect(q.error).toBeNull(); expect(q.data.autor_id).toBeNull(); expect(q.data.autor_nome).toBeNull();
  expect(q.data.antes.observacoes).toBe('Teste temporário de revisão; remover ao concluir.'); expect(q.data.depois.observacoes).toBe('Auditoria de alteração técnica temporária'); expect(q.data.antes.arquivo_hash).toBe(q.data.depois.arquivo_hash);
 });
});