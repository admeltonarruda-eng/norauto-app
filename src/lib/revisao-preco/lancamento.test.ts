import { describe, it, expect } from "vitest";
import { totalCalculado, totalDiverge, lancamentoSchema } from "./lancamento";
describe("lançamento", () => {
  it("total = litros × preço − desconto", () => { expect(totalCalculado(50, 6.519, 1)).toBe(324.95); });
  it("aviso quando o total digitado diverge mais de 0,02", () => { expect(totalDiverge(325.02, 50, 6.5)).toBe(false); expect(totalDiverge(325.03, 50, 6.5)).toBe(true); });
  it("preço com mais de 3 casas e chave sem 44 dígitos são recusados", () => {
    const b = { filial_id: crypto.randomUUID(), data: "2026-11-22", hora: "10:00", veiculo_id: crypto.randomUUID(), posto_id: crypto.randomUUID(), produto: "Diesel", litros: 10, preco_litro: 6.5, valor_total: 65, desconto: 0, tipo: "completo", km: null, horimetro: null };
    expect(lancamentoSchema.safeParse(b).success).toBe(true);
    expect(lancamentoSchema.safeParse({ ...b, preco_litro: 6.5001 }).success).toBe(false);
    expect(lancamentoSchema.safeParse({ ...b, chave_acesso: "123" }).success).toBe(false);
  });
});
