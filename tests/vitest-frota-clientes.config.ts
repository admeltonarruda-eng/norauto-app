// Isolated: no app plugins, dotenv, setup hooks or credential loading.
import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)), "bun:test": "vitest" } },
  test: { environment: "node", include: ["src/lib/frota-clientes.test.ts", "src/lib/powerfleet-diagnostico.test.js", "src/lib/powerfleet-monitor.test.js", "src/lib/saude-robos.test.js", "src/lib/saude-robos-cupom.test.ts", "src/lib/robos-permissoes.test.js", "src/lib/planilha-retentativa.test.ts", "src/lib/bluefleet-espelho.test.ts", "src/lib/telemetria-api-dados.test.ts", "src/lib/telemetria.test.ts"], exclude: ["**/.claude/**", "**/node_modules/**"] },
};
