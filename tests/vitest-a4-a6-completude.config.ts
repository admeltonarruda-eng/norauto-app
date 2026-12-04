import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    include: ["tests/a4-a6-completude.test.ts"],
    exclude: ["**/node_modules/**", "**/.claude/**"],
    maxWorkers: 1, fileParallelism: false,
  },
};
