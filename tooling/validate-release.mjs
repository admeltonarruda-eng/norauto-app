import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const HEAP_MB = 3072;

// Environment changes are restricted to the child. Never dump environment values.
export function validationCommand(task, root = ROOT, environment = process.env) {
  const env = { ...environment };
  if (task === 'typecheck') {
    return { executable: process.execPath, args: [`--max-old-space-size=${HEAP_MB}`, path.join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--extendedDiagnostics'], cwd: root, env };
  }
  if (task === 'build:vercel') {
    env.VERCEL = '1';
    env.NITRO_PRESET = 'vercel';
    return { executable: process.execPath, args: [`--max-old-space-size=${HEAP_MB}`, path.join(root, 'node_modules/vite/bin/vite.js'), 'build'], cwd: root, env };
  }
  throw new Error('Use typecheck or build:vercel');
}

export function runValidation(task) {
  const command = validationCommand(task);
  const child = spawn(command.executable, command.args, { cwd: command.cwd, env: command.env, stdio: 'inherit', shell: false });
  const signals = ['SIGINT', 'SIGTERM'];
  const handlers = new Map(signals.map(signal => [signal, () => child.kill(signal)]));
  for (const [signal, handler] of handlers) process.on(signal, handler);
  const cleanup = () => { for (const [signal, handler] of handlers) process.off(signal, handler); };
  child.once('error', () => {
    cleanup();
    console.error('Não foi possível iniciar a validação.');
    process.exitCode = 1;
  });
  child.once('exit', (code, signal) => {
    cleanup();
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { runValidation(process.argv[2]); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
