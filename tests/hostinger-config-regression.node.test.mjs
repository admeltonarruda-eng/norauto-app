import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const source = read('vite.config.ts');
const pkg = JSON.parse(read('package.json'));

test('Hostinger config uses declared plugins without the missing MCP plugin', () => {
  for (const name of ['vite', '@tanstack/react-start', '@vitejs/plugin-react', '@tailwindcss/vite', 'vite-tsconfig-paths', 'nitro']) {
    assert.ok(pkg.dependencies?.[name] || pkg.devDependencies?.[name], name);
  }
  for (const token of ['from "vite"', 'from "@tanstack/react-start/plugin/vite"', 'from "nitro/vite"', 'from "@vitejs/plugin-react"', 'from "@tailwindcss/vite"', 'from "vite-tsconfig-paths"']) {
    assert.ok(source.includes(token), token);
  }
  assert.doesNotMatch(source, /@lovable\.dev|mcpPlugin|cloudflare:workers/);
});

test('Hostinger config preserves SSR entry, version snapshot and Node output', () => {
  for (const token of ['entry: "server"', 'systemVersionPlugin({ root })', 'preset: "node-server"', '".output/server"', '".output/public"', 'environment.name === "nitro"', 'dedupe:']) {
    assert.ok(source.includes(token), token);
  }
  assert.doesNotMatch(source, /define\s*:/);
  assert.equal(pkg.scripts.build, 'vite build');
  assert.equal(pkg.scripts['build:hostinger'], 'vite build');
  assert.equal(pkg.scripts.start, 'node .output/server/index.mjs');
  assert.equal(pkg.scripts['build:vercel'], undefined);
});
