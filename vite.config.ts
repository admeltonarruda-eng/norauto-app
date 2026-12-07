import path from "node:path";
import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";
import { systemVersionPlugin } from "./tooling/versions/system-version.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const nodeBuiltins = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));

// Externalize Node builtins only for the final Nitro server, never the browser.
function hostingerNodeBuiltins(): Plugin {
  return {
    name: "norauto-hostinger-node-builtins",
    enforce: "pre",
    apply: "build",
    applyToEnvironment(environment) {
      return environment.name === "nitro";
    },
    resolveId: {
      order: "pre",
      handler(source) {
        const name = source.replace(/^node:/, "");
        if (nodeBuiltins.has(name)) return { id: `node:${name}`, external: true };
      },
    },
  };
}

// The MCP SDK probes Workers dynamically and catches missing-runtime errors.
// Keep that optional import intact in server builds; never stub it or expose it to client.
function optionalWorkerProbe(): Plugin {
  return {
    name: "norauto-optional-worker-probe",
    enforce: "pre",
    apply: "build",
    applyToEnvironment(environment) {
      return environment.name === "ssr" || environment.name === "nitro";
    },
    resolveId: {
      order: "pre",
      handler(source) {
        if (source === "cloudflare:workers") return { id: source, external: true };
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  // Server-only values remain in process.env, never in a client define map.
  Object.assign(process.env, loadEnv(mode, root, ""));
  // Generate the version snapshot before route/import resolution.
  const versionPlugin = systemVersionPlugin({ root });
  return {
    plugins: [
      versionPlugin,
      tsconfigPaths(),
      tailwindcss(),
      tanstackStart({ server: { entry: "server" } }),
      nitro({
        preset: "node-server",
        output: {
          dir: path.join(root, ".output"),
          serverDir: path.join(root, ".output/server"),
          publicDir: path.join(root, ".output/public"),
        },
      }),
      react(),
      hostingerNodeBuiltins(),
      optionalWorkerProbe(),
    ],
    resolve: {
      alias: {
        "@": path.join(root, "src"),
        // Preserve the existing e-mail SSR compatibility aliases.
        "entities/lib/decode.js": path.join(root, "node_modules/entities/lib/decode.js"),
        "entities/lib/encode.js": path.join(root, "node_modules/entities/lib/encode.js"),
      },
      dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-start"],
    },
  };
});
