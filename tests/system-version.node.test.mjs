import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, truncateSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeSourceHash, generateSystemVersion, systemVersionPlugin, LIMITS } from '../tooling/versions/system-version.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'norauto-version-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = { 'package.json': '{}\n', 'package-lock.json': '{}\n', 'vite.config.ts': 'export default {}\n', 'tsconfig.json': '{}\n', 'drizzle.config.ts': 'export default {}\n', 'src/main.ts': 'export const app = 1\n', 'public/asset.svg': '<svg/>\n', 'drizzle/0000.sql': 'SELECT 1;\n' };
  for (const [file, content] of Object.entries(files)) put(root, file, content);
  return { root, files };
}
function put(root, relative, content) { const file = path.join(root, relative); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, content); }
// Builtin patches are restricted to fixture paths; top-level cases are sequential.
function mockFs(t, method, implementation) {
  const original = fs[method];
  t.mock.method(fs, method, (...args) => implementation(original, ...args));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
}
function realSymlink(t, target, link, type) {
  try { symlinkSync(target, link, type); return true; }
  catch (error) {
    if (process.platform === 'win32' && error.code === 'EPERM') {
      t.skip('Windows does not permit this real symlink; deterministic rejection tests run separately');
      return false;
    }
    throw error;
  }
}
function ownHash(files) {
  const hash = createHash('sha256'); hash.update('norauto-source\0hash-v1\0');
  for (const name of Object.keys(files).sort()) {
    for (const bytes of [Buffer.from(name), Buffer.from(files[name].replace(/\r\n?/g, '\n'))]) { hash.update(`${bytes.length}:`); hash.update(bytes); }
  }
  return hash.digest('hex');
}
test('hash matches an independent implementation; paths sorted regardless of creation order; no .git needed', t => {
  const { root, files } = fixture(t);
  assert.equal(computeSourceHash(root), ownHash(files));
  const second = fixture(t);
  rmSync(second.root, { recursive: true }); mkdirSync(second.root);
  for (const name of Object.keys(files).reverse()) put(second.root, name, files[name]);
  assert.equal(computeSourceHash(second.root), computeSourceHash(root));
});
test('CRLF/CR normalize to LF including multibyte content; binary bytes are untouched', t => {
  const { root } = fixture(t);
  put(root, 'src/main.ts', 'ação\nnext\n'); const lf = computeSourceHash(root);
  put(root, 'src/main.ts', 'ação\r\nnext\r\n'); assert.equal(computeSourceHash(root), lf);
  put(root, 'src/main.ts', 'ação\rnext\r'); assert.equal(computeSourceHash(root), lf);
  put(root, 'public/image.png', Buffer.from([0, 13, 10, 255])); const binary = computeSourceHash(root);
  put(root, 'public/image.png', Buffer.from([0, 10, 255])); assert.notEqual(computeSourceHash(root), binary);
});
test('runtime src/public/drizzle/config/package/locks and generator changes affect fingerprint; rename/deletion too', t => {
  const { root } = fixture(t);
  let previous = computeSourceHash(root);
  for (const name of ['src/main.ts', 'public/asset.svg', 'drizzle/0000.sql', 'config/runtime.json', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json', 'drizzle.config.ts', 'wrangler.jsonc', 'tooling/versions/system-version.mjs', 'tooling/validate-release.mjs']) {
    put(root, name, 'changed\n'); const next = computeSourceHash(root); assert.notEqual(next, previous, name); previous = next;
  }
  put(root, 'src/renamed.ts', 'changed\n'); rmSync(path.join(root, 'src/main.ts')); assert.notEqual(computeSourceHash(root), previous);
});
test('excluded files, docs, generated outputs and secret paths never contribute or inspect .env.link', t => {
  const { root } = fixture(t); const before = computeSourceHash(root);
  for (const name of ['.env', '.env.production', '.git/config', '.claude/setting.json', 'node_modules/a.js', 'outputs/a.ts', 'backup/a.ts', 'src/backup/a.ts', 'src/a.backup.ts', 'src/README.md', 'src/AGENTS.md', 'src/docs/a.ts', 'public/docs/a.pdf', 'tests/a.ts', 'src/tests/a.ts', 'src/a.test.ts', 'src/a.spec.tsx', 'src/routeTree.gen.ts', 'src/generated/system-version.json', 'public/version.json', 'src/.env', 'src/.env.link', 'src/secrets/no.json', 'src/credentials.json', 'src/private-key.json', 'src/key.pem', 'src/file.unknown']) put(root, name, 'ignored');
  const excluded = path.join(root, 'src', '.env.link');
  let inspections = 0;
  // A directory entry suffices: exclusion must precede even a metadata lookup.
  for (const method of ['lstatSync', 'readFileSync']) mockFs(t, method, (original, file, ...args) => {
    if (file === excluded) { inspections++; throw new Error(`Excluded path reached ${method}`); }
    return original(file, ...args);
  });
  assert.equal(computeSourceHash(root), before);
  assert.equal(inspections, 0);
});
test('excluded real symlink is never followed', t => {
  const { root } = fixture(t); const before = computeSourceHash(root);
  if (!realSymlink(t, path.join(root, 'nonexistent-secret'), path.join(root, 'src', '.env.link'), 'file')) return;
  assert.equal(computeSourceHash(root), before);
});
test('missing required paths/lock and directory replacing file fail closed', t => {
  const { root } = fixture(t);
  rmSync(path.join(root, 'package.json')); assert.throws(() => computeSourceHash(root), /ENOENT/);
  put(root, 'package.json', '{}'); rmSync(path.join(root, 'package-lock.json')); assert.throws(() => computeSourceHash(root), /lockfile/);
  put(root, 'package-lock.json', '{}');
  rmSync(path.join(root, 'public'), { recursive: true }); put(root, 'public', 'wrong'); assert.throws(() => computeSourceHash(root), /directory/);
});
for (const location of ['source', 'root', 'ancestor']) test(`simulated ${location} symlink metadata is refused`, t => {
  const { root } = fixture(t);
  const target = location === 'source' ? path.join(root, 'src', 'main.ts') : root;
  const input = location === 'ancestor' ? path.join(root, 'src') : root;
  let inspections = 0;
  mockFs(t, 'lstatSync', (original, file, ...args) => {
    const metadata = original(file, ...args);
    if (file !== target) return metadata;
    inspections++;
    return { ...metadata, isSymbolicLink: () => true };
  });
  assert.throws(() => computeSourceHash(input), /Symlink refused/);
  assert.equal(inspections, 1);
});
test('real source symlink is refused', t => {
  const { root } = fixture(t);
  if (!realSymlink(t, 'main.ts', path.join(root, 'src', 'link.ts'), 'file')) return;
  assert.throws(() => computeSourceHash(root), /Symlink refused/);
});
test('real root and ancestor symlink are refused', t => {
  const { root } = fixture(t); const link = path.join(root, 'linked-root');
  mkdirSync(path.join(root, 'src', 'nested'));
  if (!realSymlink(t, path.join(root, 'src'), link, process.platform === 'win32' ? 'junction' : 'dir')) return;
  assert.throws(() => computeSourceHash(link), /Symlink refused/);
  assert.throws(() => computeSourceHash(path.join(link, 'nested')), /Symlink refused/);
});
test('EACCES during actual computeSourceHash read rejects instead of producing a partial hash', t => {
  const { root, files } = fixture(t); const target = path.join(root, 'src', 'main.ts');
  assert.equal(computeSourceHash(root), ownHash(files));
  const denied = Object.assign(new Error(`EACCES: permission denied, open '${target}'`), { code: 'EACCES', path: target });
  let reads = 0;
  mockFs(t, 'readFileSync', (original, file, ...args) => {
    if (file === target) { reads++; throw denied; }
    return original(file, ...args);
  });
  assert.throws(() => computeSourceHash(root), error => error === denied && error.code === 'EACCES');
  assert.equal(reads, 1);
});
test('POSIX unreadable expected file fails instead of producing a partial hash', { skip: process.platform === 'win32' ? 'POSIX file mode permissions are not enforced on Windows; injected EACCES runs separately' : false }, t => {
  const { root } = fixture(t); const file = path.join(root, 'src/main.ts');
  chmodSync(file, 0);
  t.after(() => { try { chmodSync(file, 0o644); } catch (error) { if (error.code !== 'ENOENT') throw error; } });
  if (process.getuid?.() === 0) {
    // Root bypasses file mode bits: exercise EACCES as an unprivileged process.
    chmodSync(root, 0o755);
    const script = fileURLToPath(new URL('../tooling/versions/system-version.mjs', import.meta.url));
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `import {computeSourceHash} from ${JSON.stringify(pathToFileURL(script).href)}; computeSourceHash(${JSON.stringify(root)});`], { uid: 65534, gid: 65534, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.notEqual(result.status, 0); assert.match(result.stderr, /EACCES/); assert.ok(result.stderr.includes(file));
  } else assert.throws(() => computeSourceHash(root), /EACCES/);
});
test('bounded file size, total size, file count and depth', t => {
  const { root } = fixture(t);
  put(root, 'public/huge.png', ''); truncateSync(path.join(root, 'public/huge.png'), LIMITS.maxFileBytes + 1);
  assert.throws(() => computeSourceHash(root), /file size limit/); rmSync(path.join(root, 'public/huge.png'));
  let dir = 'src'; for (let i = 0; i <= LIMITS.maxDepth; i++) dir += '/d';
  put(root, `${dir}/a.ts`, 'x'); assert.throws(() => computeSourceHash(root), /depth limit/);
  assert.equal(Object.isFrozen(LIMITS), true); assert.equal(LIMITS.maxFiles, 50000); assert.equal(LIMITS.maxTotalBytes, 512 * 1024 * 1024);
});
test('manifest contract, identical outputs, no inventories or environment leakage, stable hash/fresh UUID', t => {
  const { root } = fixture(t); process.env.VERSION_TEST_SECRET = 'never-copy'; t.after(() => delete process.env.VERSION_TEST_SECRET);
  const first = generateSystemVersion({ root });
  assert.deepEqual(Object.keys(first).sort(), ['schemaVersion', 'appId', 'releaseVersion', 'sourceHash', 'sourceAlgorithm', 'generatedAt', 'commit', 'buildId'].sort());
  assert.equal(first.schemaVersion, 1); assert.equal(first.appId, 'norauto-gestao'); assert.equal(first.releaseVersion, '1.0.0'); assert.equal(first.sourceAlgorithm, 'hash-v1'); assert.equal(first.commit, null);
  assert.match(first.sourceHash, /^[a-f0-9]{64}$/); assert.match(first.buildId, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(new Date(first.generatedAt).toISOString(), first.generatedAt);
  const a = readFileSync(path.join(root, 'src/generated/system-version.json'), 'utf8');
  assert.equal(a, readFileSync(path.join(root, 'public/version.json'), 'utf8')); assert.deepEqual(JSON.parse(a), first); assert.ok(!a.includes('never-copy') && !a.includes(root));
  assert.equal(first.sourceHash, computeSourceHash(root));
  const second = generateSystemVersion({ root, env: 'staging', commit: 'a'.repeat(40) });
  assert.equal(second.env, 'staging'); assert.equal(second.sourceHash, first.sourceHash); assert.notEqual(second.buildId, first.buildId);
  for (const options of [{ env: 'secret with spaces' }, { commit: 'short' }, { releaseVersion: 'bad' }]) assert.throws(() => generateSystemVersion({ root, ...options }));
});
for (const relative of ['public/version.json', 'src/generated', 'src/generated/system-version.json']) test(`simulated output symlink metadata is refused: ${relative}`, t => {
  const { root } = fixture(t);
  if (relative === 'src/generated') mkdirSync(path.join(root, relative));
  else put(root, relative, '{}');
  const target = path.join(root, relative);
  let inspections = 0;
  mockFs(t, 'lstatSync', (original, file, ...args) => {
    const metadata = original(file, ...args);
    if (file !== target) return metadata;
    inspections++;
    return { ...metadata, isSymbolicLink: () => true };
  });
  assert.throws(() => generateSystemVersion({ root }), /Symlink refused/);
  assert.equal(inspections, 1);
});
test('real output symlink is refused', t => {
  const { root } = fixture(t);
  if (!realSymlink(t, 'asset.svg', path.join(root, 'public/version.json'), 'file')) return;
  assert.throws(() => generateSystemVersion({ root }), /Symlink refused/);
});
test('plugin creates snapshot immediately, not in deferred hooks', t => {
  const { root } = fixture(t);
  const plugin = systemVersionPlugin({ root });
  const before = readFileSync(path.join(root, 'public/version.json'), 'utf8');
  assert.equal(plugin.name, 'norauto-system-version'); assert.equal(plugin.enforce, 'pre'); assert.equal(plugin.buildStart, undefined); assert.equal(plugin.configureServer, undefined);
  put(root, 'src/main.ts', 'edited after startup'); assert.equal(readFileSync(path.join(root, 'public/version.json'), 'utf8'), before);
  assert.notEqual(JSON.parse(before).sourceHash, computeSourceHash(root));
  assert.throws(() => plugin.config({ root: path.join(root, 'other') }), /root/);
});
test('CLI works from another cwd, generates both files and rejects unknown flags', t => {
  const { root } = fixture(t); const script = fileURLToPath(new URL('../tooling/versions/system-version.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, '--root', root, '--env', 'test'], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr); assert.equal(JSON.parse(result.stdout).sourceHash, computeSourceHash(root));
  const bad = spawnSync(process.execPath, [script, '--invalid', 'yes'], { encoding: 'utf8' }); assert.equal(bad.status, 1);
});

test('enforces total byte limit with individually legal sparse files', t => {
  const { root } = fixture(t);
  for (let i = 0; i < 9; i++) {
    const relative = `public/large-${i}.png`; put(root, relative, '');
    truncateSync(path.join(root, relative), LIMITS.maxFileBytes);
  }
  assert.throws(() => computeSourceHash(root), /total size limit/);
});
test('enforces file count limit before reading file content', t => {
  const { root } = fixture(t);
  for (let i = 0; i < LIMITS.maxFiles; i++) put(root, `src/f${i}.ts`, '');
  assert.throws(() => computeSourceHash(root), /file count limit/);
});
