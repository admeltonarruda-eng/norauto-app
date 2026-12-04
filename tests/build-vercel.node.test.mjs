import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { builtinModules, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';

// Exercita as funções reais da configuração, sem carregar plugins ou iniciar build.
const source = await readFile(new URL('../vite.config.ts', import.meta.url), 'utf8');
const trecho = source.slice(source.indexOf('const nodeBuiltins ='), source.indexOf('// Redirect TanStack'));
function carregar(env = {}, platform = 'linux', sdk = () => ({})) {
  return new Function('builtinModules', 'path', 'mcpPlugin', 'process',
    stripTypeScriptTypes(trecho) + '\nreturn { vercelNodeBuiltins, mcpComCaminhosNativos };'
  )(builtinModules, path.win32, sdk, { env, platform });
}

test('externalização limitada ao ambiente Nitro/Vercel', () => {
  const p = carregar({ NITRO_PRESET: 'vercel' }).vercelNodeBuiltins();
  assert.equal(p.applyToEnvironment({ name: 'nitro' }), true);
  for (const name of ['client', 'ssr']) assert.equal(p.applyToEnvironment({ name }), false);
  assert.equal(carregar({ VERCEL: '1' }).vercelNodeBuiltins().applyToEnvironment({ name: 'nitro' }), true);
  assert.equal(carregar({ NITRO_PRESET: 'cloudflare-module' }).vercelNodeBuiltins().applyToEnvironment({ name: 'nitro' }), false);
  assert.equal(carregar().vercelNodeBuiltins().applyToEnvironment({ name: 'nitro' }), false);
});
test('módulos nativos usam node: e pacotes comuns permanecem intactos', () => {
  const resolver = carregar().vercelNodeBuiltins().resolveId.handler;
  for (const name of ['https', 'http', 'stream', 'crypto', 'node:https', 'fs/promises']) {
    assert.deepEqual(resolver(name), { id: 'node:' + name.replace(/^node:/, ''), external: true });
  }
  for (const name of ['ws', '@lovable.dev/ai-gateway', './https', 'https://example.test']) assert.equal(resolver(name), undefined);
});
test('import opcional Cloudflare permanece externo somente pelo resolver Vercel', () => {
  const resolver = carregar().vercelNodeBuiltins().resolveId.handler;
  assert.deepEqual(resolver('cloudflare:workers'), { id: 'cloudflare:workers', external: true });
  for (const name of ['cloudflare:other', './cloudflare:workers']) assert.equal(resolver(name), undefined);
});
test('leitura Cloudflare real do SDK falha de forma controlada no Node', async () => {
  const sdk = await readFile(new URL('../node_modules/@lovable.dev/mcp-js/dist/validation-xzkdIA-x.js', import.meta.url), 'utf8');
  const start = sdk.indexOf('let cloudflareEnvPromise;');
  const end = sdk.indexOf('//#endregion', start);
  assert.ok(start >= 0 && end > start);
  const helperStart = sdk.indexOf('function describeError(err) {');
  const helperEnd = sdk.indexOf('//#endregion', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const ler = new Function('log', sdk.slice(helperStart, helperEnd) + '\n' + sdk.slice(start, end) + '\nreturn readCloudflareEnv;')({ debug() {} });
  assert.equal(await ler('__NORAUTO_TEST_NONEXISTENT'), undefined);
  assert.equal(await ler('__NORAUTO_TEST_NONEXISTENT'), undefined);
});
test('wrapper MCP normaliza só cópia do root no Windows e preserva contexto', () => {
  let recebido, contexto;
  const plugin = carregar({}, 'win32', () => ({ configResolved(config) { recebido = config; contexto = this; } })).mcpComCaminhosNativos();
  const original = { root: 'C:/projeto/app', outro: true };
  const ctx = {};
  plugin.configResolved.call(ctx, original);
  assert.equal(recebido.root, 'C:\\projeto\\app');
  assert.equal(original.root, 'C:/projeto/app');
  assert.equal(recebido.outro, true);
  assert.equal(contexto, ctx);
});
test('fora do Windows mantém plugin original', () => {
  const sdk = { name: 'sdk-original' };
  assert.equal(carregar({}, 'linux', () => sdk).mcpComCaminhosNativos(), sdk);
});
