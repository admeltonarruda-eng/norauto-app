// Executar com node --experimental-strip-types --test tests/robos-regressoes.node.test.mjs
// Sem banco, envio, dependências externas ou execução de jobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { ROBOS, avaliarRobo, precisaAtencao, deveRetentar, atualizarEpisodiosRetentativa, lerEpisodiosRetentativa, resultadoAcionamento } from '../src/lib/saude-robos.ts';
import { buscarTodas } from '../src/lib/buscar-todas.ts';
const now = new Date('2026-12-03T12:00:00Z');
const robo = ROBOS.find(r => r.nome === 'monday-sync');
const saude = (x = {}) => ({ robo, status: 'erro', motivo: '', ultimaExecucao: '2026-12-03T11:00:00Z', ultimoSucesso: '2026-12-02T00:00:00Z', ...x });
test('primeira execução com lease aparece rodando', () => {
  const s = avaliarRobo(robo, { name: robo.nome, last_run_at: null, last_ok_at: null, last_status: null, last_error: null, locked_until: '2026-12-03T12:05:00Z' }, now);
  assert.equal(s.status, 'rodando');
});
test('nunca gera atenção mas não retentativa automática', () => {
  const s = avaliarRobo(robo, undefined, now);
  assert.equal(precisaAtencao(s), true);
  assert.equal(deveRetentar(s, now), false);
});
test('falhas sucessivas não reiniciam três horas', () => {
  const s = saude({ ultimaExecucao: '2026-12-03T08:00:00Z' });
  const primeiro = atualizarEpisodiosRetentativa([s], {}, now);
  const recente = saude();
  const segundo = atualizarEpisodiosRetentativa([recente], primeiro, now);
  assert.equal(segundo[robo.nome].inicio, primeiro[robo.nome].inicio);
  assert.equal(deveRetentar(recente, now, segundo[robo.nome]), false);
});
test('fronteira de 180 minutos e intervalo de 50 minutos', () => {
  const e = { inicio: '2026-12-03T09:00:00Z', ultimoSucesso: null, ultimaTentativa: null };
  assert.equal(deveRetentar(saude(), now, e), true);
  assert.equal(deveRetentar(saude(), new Date(now.getTime() + 1), e), false);
  assert.equal(deveRetentar(saude(), now, { ...e, ultimaTentativa: '2026-12-03T11:11:00Z' }), false);
  assert.equal(deveRetentar(saude(), now, { ...e, ultimaTentativa: '2026-12-03T11:10:00Z' }), true);
});
test('erro para atraso mantém episódio e sucesso limpa', () => {
  const primeiro = atualizarEpisodiosRetentativa([saude()], {}, now);
  const atraso = atualizarEpisodiosRetentativa([saude({ status: 'atrasado' })], primeiro, now);
  assert.equal(atraso[robo.nome].inicio, primeiro[robo.nome].inicio);
  assert.deepEqual(atualizarEpisodiosRetentativa([saude({ status: 'ok' })], atraso, now), {});
  const novo = atualizarEpisodiosRetentativa([saude({ ultimoSucesso: '2026-12-03T10:00:00Z' })], atraso, now);
  assert.equal(novo[robo.nome].ultimoSucesso, '2026-12-03T10:00:00Z');
});
test('metadados inválidos e robôs desconhecidos são descartados', () => {
  assert.deepEqual(lerEpisodiosRetentativa(null), {});
  assert.deepEqual(lerEpisodiosRetentativa({ retentativasPorRobo: { estranho: { inicio: now.toISOString() }, [robo.nome]: { inicio: 'invalido' } } }), {});
});
test('exclusões de retentativa preservadas', () => {
  for (const nome of ['vigia-robos', 'powerfleet-monitor', 'abastecimento_planilha_sharepoint']) {
    assert.equal(deveRetentar(saude({ robo: ROBOS.find(r => r.nome === nome) }), now), false);
  }
  for (const status of ['rodando', 'nunca', 'parcial', 'ok']) assert.equal(deveRetentar(saude({ status }), now), false);
});
test('202, 207, parcial, falha e resultado antigo não confirmam sucesso', () => {
  const inicio = Date.now() - 1000;
  const lock = { last_status: 'ok', last_error: null, last_run_at: new Date().toISOString(), locked_until: null };
  assert.equal(resultadoAcionamento(200, { ok: true }, lock, inicio).ok, true);
  for (const http of [202, 207, 500]) assert.equal(resultadoAcionamento(http, { ok: true }, lock, inicio).ok, false);
  assert.equal(resultadoAcionamento(200, { ok: false }, lock, inicio).ok, false);
  assert.equal(resultadoAcionamento(200, {}, { ...lock, last_status: 'parcial' }, inicio).ok, false);
  assert.equal(resultadoAcionamento(200, {}, { ...lock, last_run_at: '2020-01-01' }, inicio).ok, false);
  assert.equal(resultadoAcionamento(200, {}, null, inicio).ok, false);
});
test('todas definições possuem rota sem importar ou executar jobs', async () => {
  const fonte = await readFile(new URL('../src/lib/robo-rotas.server.ts', import.meta.url), 'utf8');
  const chaves = [...fonte.matchAll(/^\s*(?:"([^"]+)"|([a-z_]+)): \(\) => import/gm)].map(m => m[1] ?? m[2]);
  assert.deepEqual([...chaves].sort(), ROBOS.map(r => r.nome).sort());
});
test('paginação supera 2000 e propaga falha em página posterior', async () => {
  const total = 2501;
  const itens = await buscarTodas(async (de, ate) => ({ data: Array.from({ length: Math.max(0, Math.min(ate + 1, total) - de) }, (_, i) => de + i), error: null }));
  assert.equal(itens.length, total);
  await assert.rejects(() => buscarTodas(async de => de ? { data: null, error: { message: 'página negada' } } : { data: Array(1000).fill(1), error: null }), /página negada/);
});

test('finalização confere erro, linha afetada e preserva parcial', async () => {
  // Substitui só o import de regra pura; dependências Supabase são import type, removidas pelo Node.
  const fonte = (await readFile(new URL('../src/lib/robo-execucao.server.ts', import.meta.url), 'utf8'))
    .replace('from "./saude-robos"', `from "${new URL('../src/lib/saude-robos.ts', import.meta.url).href}"`);
  const mod = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(fonte)).toString('base64')}`);
  let patch;
  const db = (resposta) => ({ from: () => ({ update: x => { patch = x; return { eq: () => ({ select: async () => resposta }) }; }, upsert: async () => resposta }) });
  await assert.rejects(() => mod.finalizarRobo(db({ error: { message: 'gravação negada' }, data: null }), 'monday-sync', 'ok', null, {}), /gravação negada/);
  await assert.rejects(() => mod.finalizarRobo(db({ error: null, data: [] }), 'monday-sync', 'ok', null, {}), /ausente/);
  await mod.finalizarRobo(db({ error: null, data: [{ name: 'monday-sync' }] }), 'monday-sync', 'parcial', 'uma falha', {});
  assert.equal(patch.last_status, 'parcial');
  assert.ok(patch.last_ok_at);
  await assert.rejects(() => mod.registrarRodadaRobo(db({ error: { message: 'upsert negado' }, data: null }), 'monday-sync', 'ok', null, {}), /upsert negado/);
});

test('preparação recusa rota inexistente sem importar ou executar jobs', async () => {
  const fonte = await readFile(new URL('../src/lib/robo-rotas.server.ts', import.meta.url), 'utf8');
  const mod = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(fonte)).toString('base64')}`);
  await assert.rejects(() => mod.prepararRobo('nao-existe'), /não configurada/);
  await assert.rejects(() => mod.prepararRobo('toString'), /não configurada/);
});
