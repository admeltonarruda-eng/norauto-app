// Legacy filename retained for existing test invocations; target is Hostinger Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { builtinModules, stripTypeScriptTypes } from 'node:module';
import { validationCommand } from '../tooling/validate-release.mjs';

const source = await readFile(new URL('../vite.config.ts', import.meta.url), 'utf8');
const snippet = source.slice(source.indexOf('const nodeBuiltins ='), source.indexOf('export default'));
const { plugin, probe } = new Function('builtinModules', stripTypeScriptTypes(snippet) + '\nreturn { plugin: hostingerNodeBuiltins(), probe: optionalWorkerProbe() };')(builtinModules);

test('optional Workers probe stays server-only and only externalizes its exact specifier', () => {
  assert.equal(probe.applyToEnvironment({ name: 'client' }), false);
  for (const name of ['ssr', 'nitro']) assert.equal(probe.applyToEnvironment({ name }), true);
  assert.deepEqual(probe.resolveId.handler('cloudflare:workers'), { id: 'cloudflare:workers', external: true });
  for (const name of ['cloudflare:other', './cloudflare:workers', 'ws']) assert.equal(probe.resolveId.handler(name), undefined);
});

test('Node externalization is restricted to the final Nitro environment', () => {
  assert.equal(plugin.applyToEnvironment({ name: 'nitro' }), true);
  for (const name of ['client', 'ssr']) assert.equal(plugin.applyToEnvironment({ name }), false);
});
test('builtins are external and ordinary dependencies remain resolvable', () => {
  for (const name of ['https', 'http', 'stream', 'crypto', 'node:https', 'fs/promises']) {
    assert.deepEqual(plugin.resolveId.handler(name), { id: 'node:' + name.replace(/^node:/, ''), external: true });
  }
  for (const name of ['ws', '@lovable.dev/ai-gateway', './https', 'https://example.test']) {
    assert.equal(plugin.resolveId.handler(name), undefined);
  }
});
test('validation helper selects Node server without mutating parent environment', () => {
  const env = { EXAMPLE: 'kept' };
  const command = validationCommand('build:hostinger', process.cwd(), env);
  assert.equal(command.env.NITRO_PRESET, 'node-server');
  assert.equal(command.env.VERCEL, undefined);
  assert.deepEqual(env, { EXAMPLE: 'kept' });
  assert.ok(command.args.includes('build'));
  assert.throws(() => validationCommand('build:vercel'), /build:hostinger/);
});
