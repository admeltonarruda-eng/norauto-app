/**
 * hash-v1: sorted POSIX relative UTF-8 paths, length-framed paths/content, SHA256.
 * Text allowlist normalizes CRLF and CR to LF; binary assets remain byte-exact.
 * No Git commands, environment scanning, dependencies or secret-file reads.
 * releaseVersion is a release label, NOT inferred release history.
 * Dev is a startup snapshot: restart Vite or run the CLI to regenerate; no HMR.
 */
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_ALGORITHM = 'hash-v1';
export const DEFAULT_RELEASE_VERSION = '1.0.0';
export const LIMITS = Object.freeze({ maxFiles: 50000, maxFileBytes: 64 * 1024 * 1024, maxTotalBytes: 512 * 1024 * 1024, maxDepth: 64 });
// Closed allowlists. New runtime extensions/configs must be added explicitly.
const TEXT = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css', '.scss', '.sass', '.less', '.html', '.json', '.jsonc', '.sql', '.svg', '.txt', '.xml', '.webmanifest', '.csv', '.toml', '.yaml', '.yml', '.lock']);
const BINARY = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.eot', '.pdf', '.xlsx', '.xls', '.docx', '.mp3', '.mp4', '.wasm', '.lockb']);
const ROOT_FILES = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'vite.config.ts', 'tsconfig.json', 'drizzle.config.ts', 'wrangler.jsonc', 'wrangler.toml', 'nitro.config.ts', 'components.json', 'bunfig.toml', 'vercel.json', 'netlify.toml', 'tooling/validate-release.mjs'];
const REQUIRED = new Set(['package.json', 'vite.config.ts', 'tsconfig.json', 'drizzle.config.ts']);
const TREES = [['src', true], ['public', true], ['drizzle', true], ['config', false], ['tooling/versions', false]];
const OUTPUTS = ['src/generated/system-version.json', 'public/version.json'];
function excluded(relative) {
  const parts = relative.toLowerCase().split('/');
  const name = parts.at(-1);
  return OUTPUTS.includes(relative.toLowerCase()) || parts.some(p =>
    p.startsWith('.') || /^(?:node_modules|outputs?|backups?|docs?|tests?|__tests__|__snapshots__|coverage|dist|secrets?|segredos)$/.test(p) || /(?:^|[._-])backup(?:[-_.]|$)/.test(p)) ||
    /^(?:readme|agents|claude)(?:\.|$)/.test(name) || /\.mdx?$/.test(name) ||
    /(?:^|[._-])(?:test|spec)(?:[._-]|$)/.test(name) || /^routetree\.gen\./.test(name) ||
    /(?:secret|credential|private[-_]?key|service[-_]?account|\.pem$|\.key$|\.p12$|\.pfx$)/.test(name);
}
function stat(file, optional = false) {
  try { const s = lstatSync(file); if (s.isSymbolicLink()) throw new Error(`Symlink refused: ${file}`); return s; }
  catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
}
function rootPath(root) {
  const absolute = path.resolve(root);
  // Refuse symlinks in every ancestor, not just the leaf.
  let current = path.parse(absolute).root;
  for (const part of absolute.slice(current.length).split(path.sep).filter(Boolean)) { current = path.join(current, part); if (!stat(current).isDirectory()) throw new Error(`Not a directory: ${current}`); }
  return absolute;
}
function frame(hash, value) { hash.update(String(value.length)); hash.update(':'); hash.update(value); }
export function computeSourceHash(root) {
  root = rootPath(root);
  const files = [];
  function collect(relative, optional = false, depth = 0) {
    if (excluded(relative)) return;
    if (depth > LIMITS.maxDepth) throw new Error('Source depth limit exceeded');
    const absolute = path.join(root, ...relative.split('/'));
    const s = stat(absolute, optional);
    if (!s) return;
    if (s.isDirectory()) {
      for (const name of readdirSync(absolute)) collect(`${relative}/${name}`, false, depth + 1);
    } else if (s.isFile()) {
      const extension = path.posix.extname(relative).toLowerCase();
      if (TEXT.has(extension) || BINARY.has(extension)) files.push(relative);
    } else { throw new Error(`Unsupported filesystem entry: ${relative}`); }
  }
  for (const relative of ROOT_FILES) {
    const s = stat(path.join(root, relative), !REQUIRED.has(relative));
    if (s && !s.isFile()) throw new Error(`Expected file: ${relative}`);
    if (s) collect(relative);
  }
  for (const [relative, required] of TREES) {
    const s = stat(path.join(root, relative), !required);
    if (s && !s.isDirectory()) throw new Error(`Expected directory: ${relative}`);
    if (s) collect(relative);
  }
  if (!files.some(f => /^(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/.test(f))) throw new Error('Expected at least one supported lockfile');
  if (files.length > LIMITS.maxFiles) throw new Error('Source file count limit exceeded');
  const hash = createHash('sha256'); hash.update('norauto-source\0hash-v1\0');
  let total = 0;
  for (const relative of files.sort()) {
    const absolute = path.join(root, ...relative.split('/'));
    const before = stat(absolute);
    if (!before.isFile()) throw new Error(`Expected file: ${relative}`);
    if (before.size > LIMITS.maxFileBytes) throw new Error(`Source file size limit exceeded: ${relative}`);
    total += before.size;
    if (total > LIMITS.maxTotalBytes) throw new Error('Source total size limit exceeded');
    let content = readFileSync(absolute);
    const after = stat(absolute);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino || content.length !== before.size) throw new Error(`Source changed during read: ${relative}; retry generation`);
    if (TEXT.has(path.posix.extname(relative).toLowerCase())) content = Buffer.from(content.toString('utf8').replace(/\r\n?/g, '\n'), 'utf8');
    frame(hash, Buffer.from(relative, 'utf8')); frame(hash, content);
  }
  return hash.digest('hex');
}
function outputTarget(root, relative) {
  const parts = relative.split('/'); let current = root;
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part);
    const s = stat(current, true);
    if (!s) mkdirSync(current); else if (!s.isDirectory()) throw new Error(`Expected directory: ${current}`);
  }
  const target = path.join(current, parts.at(-1));
  const s = stat(target, true);
  if (s && !s.isFile()) throw new Error(`Expected file: ${target}`);
  return target;
}
/** options: { root, releaseVersion?, env?, commit? }. env is a PUBLIC label, never process.env. */
export function generateSystemVersion({ root, releaseVersion, env, commit = null } = {}) {
  if (typeof root !== 'string') throw new TypeError('root is required');
  const releaseFile = path.join(root, 'tooling', 'versions', 'release.json');
  if (releaseVersion === undefined) {
    const s = stat(releaseFile, true);
    releaseVersion = s ? JSON.parse(readFileSync(releaseFile, 'utf8')).releaseVersion : DEFAULT_RELEASE_VERSION;
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(releaseVersion)) throw new Error('Invalid releaseVersion');
  if (env !== undefined && (typeof env !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/.test(env))) throw new Error('env must be a short public label');
  if (commit !== null && (typeof commit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))) throw new Error('commit must be null or a full hexadecimal Git SHA');
  root = rootPath(root);
  const manifest = { schemaVersion: 1, appId: 'norauto-gestao', releaseVersion, sourceHash: computeSourceHash(root), sourceAlgorithm: SOURCE_ALGORITHM, generatedAt: new Date().toISOString(), commit, ...(env === undefined ? {} : { env }), buildId: randomUUID() };
  // Both outputs use the SAME serialization and buildId. Synchronous completion
  // before Vite config evaluation continues avoids startup/import races.
  const targets = OUTPUTS.map(relative => outputTarget(root, relative));
  const payload = JSON.stringify(manifest, null, 2) + '\n';
  for (const target of targets) {
    const temporary = `${target}.${randomUUID()}.tmp`;
    try { writeFileSync(temporary, payload, { flag: 'wx' }); renameSync(temporary, target); }
    finally { try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  }
  return manifest;
}
/** Call while evaluating vite.config, NOT buildStart/configResolved. */
export function systemVersionPlugin(options) {
  generateSystemVersion(options);
  return { name: 'norauto-system-version', enforce: 'pre', config(config) {
    if (config.root && path.resolve(config.root) !== path.resolve(options.root)) throw new Error('System version root must match Vite root');
  } };
}
const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const options = { root: fileURLToPath(new URL('../../', import.meta.url)) };
    const flags = new Map([['--root', 'root'], ['--release', 'releaseVersion'], ['--env', 'env'], ['--commit', 'commit']]);
    for (let i = 2; i < process.argv.length; i += 2) {
      const key = flags.get(process.argv[i]); const value = process.argv[i + 1];
      if (!key || !value || value.startsWith('--')) throw new Error('Usage: node tooling/versions/system-version.mjs [--root DIR] [--release SEMVER] [--env PUBLIC_LABEL] [--commit FULL_SHA]');
      options[key] = value;
    }
    console.log(JSON.stringify(generateSystemVersion(options), null, 2));
  } catch (error) { console.error(`System version generation failed: ${error.message}`); process.exitCode = 1; }
}
