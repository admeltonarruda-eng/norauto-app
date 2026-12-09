import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');

test('Hostinger keeps its fixed build command and Node 22 runtime', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.engines.node, '22.x');
  assert.equal(pkg.scripts.build, 'vite build');
  assert.equal(pkg.scripts['build:hostinger'], 'vite build');
  assert.match(read('.npmrc'), /^node-options=--max-old-space-size=8192$/m);
});

test('unused deployment dependencies and local self-reference stay removed', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  for (const name of ['@cloudflare/vite-plugin', '@lovable.dev/mcp-js', 'tanstack_start_ts']) {
    assert.equal(pkg.dependencies[name], undefined, name);
    assert.equal(lock.packages[''].dependencies[name], undefined, name);
    assert.equal(lock.packages['node_modules/' + name], undefined, name);
  }
  assert.equal(lock.packages[''].engines.node, '22.x');
});

test('badge PDF engine is loaded only during badge generation', () => {
  const source = read('src/components/sgg/Cracha.ts');
  assert.doesNotMatch(source, /^import .*from ["']jspdf["']/m);
  assert.match(source, /async function gerarCracha[\s\S]*await import\("jspdf"\)/);
});
