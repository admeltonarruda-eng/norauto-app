// Config isolada: não carrega Vite/Cloudflare nem inicializa integrações reais.
import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["src/lib/fatura-posto.functions.test.ts", "src/lib/fatura-posto-criterios.test.ts"] },
};
