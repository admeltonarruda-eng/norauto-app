import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  test: { environment: "node", include: ["src/lib/monday-cupons-resultado.test.ts", "tests/monday-anexos-confiabilidade.test.ts", "tests/cupom-confiabilidade.test.ts"], exclude: ["**/.claude/**", "**/node_modules/**"] },
};
