export interface SystemVersionOptions {
  root: string;
  /** Release label only; defaults to 1.0.0, no historical inference. */
  releaseVersion?: string;
  /** Optional PUBLIC label. Never pass secrets or a process.env object. */
  env?: string;
  /** Full 40/64 lowercase hex SHA, or null (default). No Git invocation. */
  commit?: string | null;
}
export interface SystemVersion {
  schemaVersion: 1;
  appId: 'norauto-gestao';
  releaseVersion: string;
  sourceHash: string;
  sourceAlgorithm: 'hash-v1';
  generatedAt: string;
  commit: string | null;
  env?: string;
  buildId: string;
}
export const SOURCE_ALGORITHM: 'hash-v1';
export const DEFAULT_RELEASE_VERSION: '1.0.0';
export const LIMITS: Readonly<{ maxFiles: number; maxFileBytes: number; maxTotalBytes: number; maxDepth: number }>;
export function computeSourceHash(root: string): string;
export function generateSystemVersion(options: SystemVersionOptions): SystemVersion;
/** Synchronously creates both JSON files on invocation, BEFORE Vite resolves imports.
 * Development snapshot stays stale until CLI regeneration / Vite restart. */
export function systemVersionPlugin(options: SystemVersionOptions): {
  name: string;
  enforce: 'pre';
  config(config: { root?: string }): void;
};
