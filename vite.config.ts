// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import path from "node:path";
import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { systemVersionPlugin } from "./tooling/versions/system-version.mjs";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";

// Generate synchronously BEFORE defineConfig/import resolution, not in buildStart.
// Dev is a startup snapshot (no HMR regeneration): restart Vite or run
// node tooling/versions/system-version.mjs to regenerate both identical manifests.
const versionPlugin = systemVersionPlugin({ root: fileURLToPath(new URL(".", import.meta.url)) });

// Server-only env vars (no VITE_ prefix) for server routes — never added to the client bundle.
Object.assign(process.env, loadEnv(process.env.NODE_ENV === "production" ? "production" : "development", process.cwd(), ""));

// Vercel executa Node: seus módulos nativos não são pacotes para o CommonJS resolver.
// Restrito ao ambiente final Nitro; nunca externaliza módulos do cliente ou do Cloudflare.
const nodeBuiltins = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
function vercelNodeBuiltins(): Plugin {
  return {
    name: "norauto-vercel-node-builtins",
    enforce: "pre",
    apply: "build",
    applyToEnvironment(environment) {
      return environment.name === "nitro" && (process.env.NITRO_PRESET === "vercel" || process.env.VERCEL === "1");
    },
    resolveId: {
      order: "pre",
      handler(source) {
        const name = source.replace(/^node:/, "");
        if (nodeBuiltins.has(name)) return { id: `node:${name}`, external: true };
        // Import dinâmico opcional do SDK MCP, protegido por catch fora do Cloudflare.
        // Preserva o fallback do SDK no Node, sem criar um módulo falso nem afetar Workers.
        if (source === "cloudflare:workers") return { id: source, external: true };
      },
    },
  };
}

// MCP 3.6 normaliza root no Vite, mas compara com path.sep no Windows.
// Converte somente a cópia entregue ao hook do SDK, preservando a configuração global.
function mcpComCaminhosNativos(): Plugin {
  const plugin = mcpPlugin() as Plugin;
  if (process.platform !== "win32") return plugin;
  const hook = plugin.configResolved;
  if (!hook) return plugin;
  const handler = typeof hook === "function" ? hook : hook.handler;
  plugin.configResolved = function (config) {
    return handler.call(this, { ...config, root: path.resolve(config.root) });
  };
  return plugin;
}

// Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
// @cloudflare/vite-plugin builds from this — wrangler.jsonc main alone is insufficient.
export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    plugins: [versionPlugin, vercelNodeBuiltins(), mcpComCaminhosNativos()],
    resolve: {
      alias: {
        // Pin entities to the hoisted 4.5.0 copy (nested v7 breaks e-mail rendering in SSR).
        "entities/lib/decode.js": path.resolve(process.cwd(), "node_modules/entities/lib/decode.js"),
        "entities/lib/encode.js": path.resolve(process.cwd(), "node_modules/entities/lib/encode.js"),
      },
    },
  },
});
