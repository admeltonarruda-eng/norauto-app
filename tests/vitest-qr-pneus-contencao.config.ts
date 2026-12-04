import { fileURLToPath } from "node:url";

export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    include: ["src/lib/qr-frota.test.js", "src/lib/qr-frota-a5.test.ts", "src/components/pneus/montagem-contencao.test.ts"],
    setupFiles: ["tests/qr-pneus-sem-rede.ts"],
    maxWorkers: 1,
    fileParallelism: false,
  },
};
