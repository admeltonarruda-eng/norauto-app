import { describe, it, expect } from "vitest";
import { avaliarPortao, flagLigada } from "./pipeline-risco";
describe("portão de risco", () => {
  it("risco baixo + componente = automático", () => expect(avaliarPortao("baixo", ["src/components/X.tsx"]).autoAplicavel).toBe(true));
  it("migração nunca é automática", () => expect(avaliarPortao("baixo", ["drizzle/migrations/0001_x.sql"]).autoAplicavel).toBe(false));
  it("supabase/migrations bloqueado", () => expect(avaliarPortao("baixo", ["supabase/migrations/a.sql"]).autoAplicavel).toBe(false));
  it("auth bloqueado", () => expect(avaliarPortao("baixo", ["src/routes/login.tsx"]).autoAplicavel).toBe(false));
  it(".env bloqueado", () => expect(avaliarPortao("baixo", [".env"]).autoAplicavel).toBe(false));
  it("pagamento bloqueado", () => expect(avaliarPortao("baixo", ["src/components/PagamentoForm.tsx"]).autoAplicavel).toBe(false));
  it("risco médio não é automático", () => expect(avaliarPortao("medio", ["src/components/X.tsx"]).autoAplicavel).toBe(false));
  it("fora da allowlist vai para humano", () => expect(avaliarPortao("baixo", ["package.json"]).autoAplicavel).toBe(false));
});
describe("flag de IA", () => {
  const f = { solicitante_id: "u1", liberar_todos_em: "2026-11-22T00:00:00Z" };
  const antes = new Date("2026-11-21T00:00:00Z");
  it("antes do prazo só o solicitante", () => { expect(flagLigada(f, "u1", antes)).toBe(true); expect(flagLigada(f, "u2", antes)).toBe(false); });
  it("depois do prazo todos", () => expect(flagLigada(f, "u2", new Date("2026-11-23T00:00:00Z"))).toBe(true));
});
