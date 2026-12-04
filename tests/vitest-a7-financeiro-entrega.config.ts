import { fileURLToPath } from "node:url";

// Sem plugins do app, descoberta global, rede ou suítes de outros agentes.
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    include: ["src/components/chamados/a7-confiabilidade.test.tsx", "src/components/chamados/a7-detalhe-ui.test.tsx", "src/components/financeiro/receber-entrega.test.tsx", "src/components/financeiro/confiabilidade.test.tsx"],
    exclude: ["**/.claude/**", "**/node_modules/**"],
    maxWorkers: 1,
    fileParallelism: false,
  },
};
