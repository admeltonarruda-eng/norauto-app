import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: { include: ["src/components/abastecimento/PadronizarProdutos.test.tsx"], maxWorkers: 1, fileParallelism: false },
};
