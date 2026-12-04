import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";

// Transitional Windows compatibility: Vite normalizes root to '/', while the
// MCP generator checks containment with node:path.sep. Keep the fix scoped to
// the plugin's input; never mutate Vite's shared config or node_modules.
function compatibleMcpPlugin() {
  const plugin = mcpPlugin();
  const hook = plugin.configResolved;
  if (typeof hook !== "function") {
    throw new Error("MCP plugin configResolved contract changed; review compatibility adapter");
  }
  plugin.configResolved = function (config) {
    return hook.call(this, { ...config, root: path.resolve(config.root) });
  };
  return plugin;
}

export default defineConfig(({ mode, command }) => {
  // Local startup is opt-in: do not automatically load the tracked production .env.
  // Only VITE_* values are exposed by Vite; never define process.env in the client.
  const envDir = path.resolve(process.cwd(), ".local-env");
  Object.assign(process.env, loadEnv(mode, envDir, ""));

  return {
    envDir,
    plugins: [
      {
        name: "server-native-https",
        enforce: "pre",
        resolveId: {
          order: "pre",
          async handler(source, importer, options) {
            if (source !== "https") return null;
            if (this.environment.name !== "ssr") {
              throw new Error(
                `Unexpected native https import in ${this.environment.name}: ${importer}`,
              );
            }
            // CommonJS resolution can bypass environment aliases. Delegate the
            // builtin explicitly to Cloudflare instead of the broken npm package.
            return this.resolve("node:https", importer, { ...options, skipSelf: true });
          },
        },
      },
      ...(command === "build" ? [cloudflare({ viteEnvironment: { name: "ssr" } })] : []),
      tsConfigPaths(),
      tailwindcss(),
      tanstackStart({ server: { entry: "server" } }),
      react(),
      // Transitional runtime dependency: retain generated routes until the
      // independent MCP implementation is ready. This is not a full exit yet.
      compatibleMcpPlugin(),
    ],
    server: { host: "127.0.0.1" },
    resolve: {
      dedupe: ["react", "react-dom", "@tanstack/react-router"],
      alias: {
        "@": path.resolve(process.cwd(), "src"),
        "entities/lib/decode.js": path.resolve(
          process.cwd(),
          "node_modules/entities/lib/decode.js",
        ),
        "entities/lib/encode.js": path.resolve(
          process.cwd(),
          "node_modules/entities/lib/encode.js",
        ),
      },
    },
  };
});
