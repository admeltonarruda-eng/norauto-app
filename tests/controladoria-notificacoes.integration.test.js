import { describe, expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const url = process.env['VITE_SUPABASE_URL'], key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const sessionPath = process.env['CONTROLADORIA_NOTIFICACOES_SESSION'], fixturePath = process.env['CONTROLADORIA_NOTIFICACOES_FIXTURE'];
describe.skipIf(!url || !key || !sessionPath || !fixturePath || process.env['CONTROLADORIA_NOTIFICACOES_RESTRITO'] === '1')('Controladoria — notificações reais de ações críticas', () => {
 const { session } = sessionPath ? JSON.parse(readFileSync(sessionPath, 'utf8')) : {};
 const fixture = fixturePath ? JSON.parse(readFileSync(fixturePath, 'utf8')) : {};
 const db = createClient(url, key, { accessToken: async () => session.access_token, auth: { persistSession: false } });
 const anon = createClient(url, key, { auth: { persistSession: false } });
 const evento = crypto.randomUUID();
 const args = { _importacao: fixture.id, _evento: evento, _formato: 'csv', _origem: 'controladoria-auditoria', _quantidade: 3, _titulo: 'Recorte temporário para conferência' };
 test('alteração gera aviso com horário e identificação técnica, sem inventar responsável', async () => {
  const q = await db.rpc('ctrl_consultar_notificacoes', { _limite: 50 });
  expect(q.error).toBeNull();
  const a = q.data.find(e => e.importacao_id === fixture.id && e.acao === 'alterado');
  expect(a).toBeDefined(); expect(a.autor_id).toBeNull(); expect(a.autor_nome).toBeNull();
  expect(Date.parse(a.ocorreu_em)).toBeGreaterThan(Date.now() - 3600000);
 });
 test('revisão e validação geram avisos com o usuário real e horário', async () => {
  const r = { _importacao: fixture.id, _alerta: 'Dados:B3', _status: 'em_revisao', _responsavel: 'Equipe temporária', _justificativa: 'Verificação automatizada sem corrigir valores', _versao: 0 };
  expect((await db.rpc('ctrl_registrar_revisao', r)).error).toBeNull();
  expect((await db.rpc('ctrl_registrar_revisao', { ...r, _status: 'aprovado', _versao: 1 })).error).toBeNull();
  const q = await db.rpc('ctrl_consultar_notificacoes', { _limite: 50 }); expect(q.error).toBeNull();
  for (const acao of ['em_revisao', 'aprovado']) {
   const e = q.data.find(n => n.importacao_id === fixture.id && n.acao === acao);
   expect(e).toBeDefined(); expect(e.autor_id).toBe(session.user.id);
   expect(Date.parse(e.ocorreu_em)).toBeGreaterThan(Date.now() - 3600000);
  }
 });
 test('exportação cria só um aviso em retries, com recorte e responsável', async () => {
  expect((await db.rpc('ctrl_registrar_exportacao', args)).error).toBeNull();
  expect((await db.rpc('ctrl_registrar_exportacao', args)).error).toBeNull();
  const q = await db.from('ctrl_auditoria').select('*').eq('id', evento).single(); expect(q.error).toBeNull();
  expect(q.data.acao).toBe('exportado'); expect(q.data.autor_id).toBe(session.user.id);
  expect(q.data.depois.formato).toBe('csv'); expect(q.data.depois.quantidade).toBe(3);
  const n = await db.from('ctrl_notificacoes').select('id').eq('auditoria_id', evento); expect(n.error).toBeNull(); expect(n.data).toHaveLength(1);
 });
 test('leituras só podem ser registradas para o próprio usuário e removem o aviso da consulta', async () => {
  const n = await db.from('ctrl_notificacoes').select('id').eq('auditoria_id', evento).single(); expect(n.error).toBeNull();
  expect((await db.from('ctrl_notificacao_leituras').insert({ notificacao_id: n.data.id, user_id: '00000000-0000-4000-8000-000000000099' })).error).not.toBeNull();
  expect((await db.from('ctrl_notificacao_leituras').insert({ notificacao_id: n.data.id, user_id: session.user.id })).error).toBeNull();
  const q = await db.rpc('ctrl_consultar_notificacoes', { _limite: 50 }); expect(q.error).toBeNull(); expect(q.data.some(e => e.id === n.data.id)).toBe(false);
 });
 test('anônimo não pode consultar nem registrar notificações', async () => {
  expect((await anon.rpc('ctrl_consultar_notificacoes', { _limite: 50 })).error).not.toBeNull();
  expect((await anon.rpc('ctrl_registrar_exportacao', { ...args, _evento: crypto.randomUUID() })).error).not.toBeNull();
 });
 test('dados e fórmulas não mudam ao notificar validação/exportação', async () => {
  const q = await db.from('ctrl_importacoes').select('arquivo_hash,workbook').eq('id', fixture.id).single(); expect(q.error).toBeNull();
  expect(q.data.arquivo_hash).toBe(fixture.hash);
  const c = q.data.workbook.abas[0].celulas.find(c => c.endereco === 'B3');
  expect(c.formula).toBe('B2/0'); expect(c.erro).toBe('#DIV/0!'); expect(c.valor).toBeNull();
 });
});
describe.skipIf(!url || !key || !sessionPath || !fixturePath || process.env['CONTROLADORIA_NOTIFICACOES_RESTRITO'] !== '1')('Controladoria — avisos de usuário limitado à filial', () => {
 const { session } = sessionPath ? JSON.parse(readFileSync(sessionPath, 'utf8')) : {};
 const fixture = fixturePath ? JSON.parse(readFileSync(fixturePath, 'utf8')) : {};
 const db = createClient(url, key, { accessToken: async () => session.access_token, auth: { persistSession: false } });
 const estrangeira = process.env['CONTROLADORIA_NOTIFICACOES_OUTRA_FILIAL'];
 test('avisos da própria filial são visíveis, outra filial não aparece nem por consulta direta', async () => {
  expect(estrangeira).toBeTruthy();
  const q = await db.rpc('ctrl_consultar_notificacoes', { _limite: 50 }); expect(q.error).toBeNull();
  expect(q.data.some(e => e.importacao_id === fixture.id)).toBe(true);
  expect(q.data.some(e => e.importacao_id === estrangeira)).toBe(false);
  const a = await db.from('ctrl_auditoria').select('id').eq('importacao_id', estrangeira); expect(a.error).toBeNull(); expect(a.data).toHaveLength(0);
 });
 test('sem acesso ao contrato não se pode registrar exportação ou forjar validação', async () => {
  const q = await db.rpc('ctrl_registrar_exportacao', { _importacao: estrangeira, _evento: crypto.randomUUID(), _formato: 'csv', _origem: 'controladoria-auditoria', _quantidade: 1, _titulo: 'Tentativa em outra filial' }); expect(q.error).not.toBeNull();
  const r = await db.rpc('ctrl_registrar_revisao', { _importacao: fixture.id, _alerta: 'Dados:B3', _status: 'aprovado', _responsavel: 'Tentativa não autorizada', _justificativa: 'Tentativa sem permissão', _versao: 2 }); expect(r.error).not.toBeNull();
 });
});