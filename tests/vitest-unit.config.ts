// Offline smoke suite only. No app Vite config, .env, server functions or integration tests.
// This is intentionally not the full regression suite.
export default {
  envDir: false,
  resolve: { alias: { "@": new URL("../src", import.meta.url).pathname } },
  test: {
    globals: false,
    include: [
      "src/lib/area-cliente-verificacao.test.ts",
      "src/lib/agenda-cliente.test.ts",
      "src/lib/atalhos/atalhos.test.ts",
      "src/lib/balde-arla.test.ts",
    ],
  },
};
