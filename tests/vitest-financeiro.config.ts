import { fileURLToPath } from "node:url";

// Isolado do plugin do aplicativo; fileURLToPath preserva caminhos Windows.
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: { include: ["src/components/financeiro/confiabilidade.test.tsx"], maxWorkers: 1, fileParallelism: false },
};
