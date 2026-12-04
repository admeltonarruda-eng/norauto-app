// Verificações estruturais apenas: não comprovam execução SQL/RLS em PostgreSQL.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const sql = readFileSync(new URL('../drizzle/migrations/0257_telemetria_tratativa_exclusiva.sql', import.meta.url), 'utf8');
const journal = JSON.parse(readFileSync(new URL('../drizzle/migrations/meta/_journal.json', import.meta.url), 'utf8'));
test('migration registrada uma vez, sem execução automática neste teste', () => {
  assert.equal(journal.entries.filter(e=>e.tag==='0257_telemetria_tratativa_exclusiva').length,1);
  assert.match(sql,/BEGIN;[\s\S]*COMMIT;/);
});
test('revoga escrita direta e mantém RPC autenticada com search_path fixo', () => {
  assert.match(sql,/REVOKE UPDATE ON public\.telemetria_ocorrencias FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/REVOKE INSERT, UPDATE, DELETE ON public\.telemetria_tratativas FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/SECURITY DEFINER SET search_path = public, pg_temp/);
  assert.match(sql,/REVOKE ALL ON FUNCTION[\s\S]*FROM PUBLIC, anon/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION[\s\S]*TO authenticated/);
  assert.doesNotMatch(sql,/set_config\(/);
});
test('RPC exige sessão, papel, visibilidade e filial de escrita antes da mutação', () => {
  assert.match(sql,/u IS NULL OR NOT coalesce\(public.telemetria_pode_ver\(u\), false\)/);
  assert.match(sql,/WHERE id = _ocorrencia AND public.filial_visivel\(u, filial_id\)[\s\S]*filiais_permitidas\(u\)\) FOR UPDATE/);
  assert.match(sql,/o.status IN \('concluida', 'improcedente'\)/);
  for(const key of ['_medida','_descricao','_responsavel','_status']) assert.ok(sql.includes(`${key} IS NULL`));
  assert.match(sql,/VALUES \(_ocorrencia, trim\(_medida\), trim\(_descricao\), _status, u\)/);
});
test('RLS de criação impede encerramento e autoria falsificada sem exigir prazo nulo', () => {
  assert.match(sql,/status = 'aberta' AND criado_por = auth.uid\(\)/);
  const policies = sql.slice(0, sql.indexOf('CREATE OR REPLACE FUNCTION'));
  assert.doesNotMatch(policies,/\bresponsavel IS NULL|\bprazo_em IS NULL/);
  assert.equal((sql.match(/public.telemetria_pode_ver\(auth.uid\(\)\)/g)||[]).length,3);
});
