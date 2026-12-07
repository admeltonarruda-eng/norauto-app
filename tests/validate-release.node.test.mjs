import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validationCommand, HEAP_MB } from '../tooling/validate-release.mjs';

test('typecheck checks the complete project with a bounded Node heap', () => {
  const root = path.resolve('a folder with spaces');
  const command = validationCommand('typecheck', root, { TEST_SENTINEL: 'private-test' });
  assert.equal(HEAP_MB, 3072);
  assert.equal(command.executable, process.execPath);
  assert.deepEqual(command.args, ['--max-old-space-size=3072', path.join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--extendedDiagnostics']);
  assert.equal(command.cwd, root);
  assert.equal(command.env.TEST_SENTINEL, 'private-test');
});
test('Hostinger preset applies only to the build child; parent is untouched', () => {
  const root = path.resolve('.');
  const original = Object.freeze({ NITRO_PRESET: 'other-preset', TEST_SENTINEL: 'private-test' });
  const command = validationCommand('build:hostinger', root, original);
  assert.deepEqual(original, { NITRO_PRESET: 'other-preset', TEST_SENTINEL: 'private-test' });
  assert.equal(command.env.NITRO_PRESET, 'node-server');
  assert.equal(command.env.VERCEL, undefined);
  assert.deepEqual(command.args, ['--max-old-space-size=3072', path.join(root, 'node_modules/vite/bin/vite.js'), 'build']);
  assert.equal(validationCommand('typecheck', root, original).env.NITRO_PRESET, 'other-preset');
});
test('unknown task fails without starting a build or printing environment', () => {
  assert.throws(() => validationCommand('deploy'), /Use typecheck or build:hostinger/);
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../tooling/validate-release.mjs', import.meta.url)), 'deploy'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Use typecheck or build:hostinger/);
});
