// Local-first staging deployment. No login, secrets upload, database or production deploy.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const action = process.argv[2];
const actions = new Set(["check", "build", "dry-run", "deploy"]);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!actions.has(action)) fail("Use check, build, dry-run or deploy.");
// Importing this script must never inherit production integration credentials.
// A minimal child environment excludes all application secrets and root .env.
const childEnv = {};
for (const name of [
  "PATH",
  "Path",
  "SystemRoot",
  "SYSTEMROOT",
  "ComSpec",
  "TEMP",
  "TMP",
  "USERPROFILE",
  "HOME",
  "LOCALAPPDATA",
  "APPDATA",
  "CI",
]) {
  if (process.env[name]) childEnv[name] = process.env[name];
}
Object.assign(childEnv, {
  CLOUDFLARE_ENV: "staging",
  WRANGLER_SEND_METRICS: "false",
  WRANGLER_LOG_SANITIZE: "true",
});

const envDir = path.join(root, ".local-env");
const envFile = path.join(envDir, ".env.staging");
if (!existsSync(envFile))
  fail(
    "Create .local-env/.env.staging using .env.example with an isolated test backend. Never copy production secrets.",
  );
const env = loadEnv("staging", envDir, "");
for (const name of [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_PROJECT_ID",
]) {
  if (!env[name] || /fixture|placeholder|replace/i.test(env[name]))
    fail(`Configure ${name} for isolated staging.`);
}
const allowed = new Set([
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_PROJECT_ID",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
]);
// Check the local files, not all inherited environment variables returned by loadEnv.
for (const filename of [".env", ".env.local", ".env.staging", ".env.staging.local"]) {
  const file = path.join(envDir, filename);
  if (!existsSync(file)) continue;
  const keys = [
    ...readFileSync(file, "utf8").matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm),
  ].map((m) => m[1]);
  if (keys.some((key) => !allowed.has(key)))
    fail(
      "Staging environment contains unsupported keys. Keep provider/admin/cron secrets out of the initial staging build.",
    );
}
if (/^(sb_secret_|eyJ)/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
  // Legacy JWT public keys need separate manual classification; never guess their role.
  fail(
    "Use a Supabase sb_publishable_ key for staging; secret keys and unclassified legacy JWTs are rejected.",
  );
}
if (!env.VITE_SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_"))
  fail("Expected a staging Supabase publishable key.");
let url;
try {
  url = new URL(env.VITE_SUPABASE_URL);
} catch {
  fail("Invalid staging Supabase URL.");
}
if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname))
  fail("Staging backend must use HTTPS.");
if (["dry-run", "deploy"].includes(action) && ["127.0.0.1", "localhost"].includes(url.hostname))
  fail("A deployed Worker cannot use your local Supabase address.");
if (process.env.STAGING_ISOLATED_BACKEND_CONFIRMED !== "yes")
  fail(
    "After verifying this is NOT the production Supabase, set STAGING_ISOLATED_BACKEND_CONFIRMED=yes. The script cannot prove data isolation.",
  );

function run(entry, args) {
  const result = spawnSync(
    process.execPath,
    ["--max-old-space-size=4096", path.join(root, entry), ...args],
    { cwd: root, env: childEnv, stdio: "inherit" },
  );
  if (result.error) fail(`Could not start tool: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(
  "Staging configuration checked; no credentials printed. Public routes and schedules remain disabled.",
);
if (action === "check") process.exit(0);
if (action === "deploy" && process.env.CONFIRM_STAGING_DEPLOY !== "yes")
  fail(
    "Publication requires explicit CONFIRM_STAGING_DEPLOY=yes. No production deployment is available here.",
  );
// Always rebuild: never publish a stale artifact from a previous environment.
run("node_modules/vite/bin/vite.js", ["build", "--mode", "staging"]);
const redirect = path.join(root, ".wrangler/deploy/config.json");
if (!existsSync(redirect))
  fail("Build produced no Cloudflare deploy configuration. Refusing deployment.");
const metadata = JSON.parse(readFileSync(redirect, "utf8"));
if (typeof metadata.configPath !== "string")
  fail("Unsupported generated Cloudflare config format.");
const generated = path.resolve(path.dirname(redirect), metadata.configPath);
const config = JSON.parse(readFileSync(generated, "utf8"));
if (config.name !== "norauto-app-staging" || config.targetEnvironment !== "staging")
  fail("Generated configuration is not the expected staging Worker.");
if (
  config.workers_dev !== false ||
  config.preview_urls !== false ||
  config.routes?.length ||
  config.triggers?.crons?.length
)
  fail("Initial staging must have no public routes, preview URLs or cron triggers.");
if (action === "build") process.exit(0);
// Only the explicitly authorized publishing step may access Cloudflare credentials.
if (action === "deploy") {
  for (const key of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"]) {
    if (!process.env[key]) fail(`Set ${key} securely before publishing.`);
    childEnv[key] = process.env[key];
  }
}
run("node_modules/wrangler/bin/wrangler.js", [
  "deploy",
  "--config",
  generated,
  ...(action === "dry-run" ? ["--dry-run"] : []),
]);
