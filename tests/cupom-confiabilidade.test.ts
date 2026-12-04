import { afterEach, expect, it, vi } from "vitest";
const { finalizar, ia } = vi.hoisted(() => ({ finalizar: vi.fn(), ia: vi.fn() }));
vi.mock("../src/lib/robo-execucao.server", () => ({ finalizarRobo: finalizar }));
vi.mock("../src/lib/abastecimento-auditoria.functions", () => ({ CUPOM_SCHEMA: {} }));
vi.mock("../src/lib/foto-cupom.server", () => ({ prepararFoto: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", () => ({ generateResponse: ia }));
import { lerCuponsPendentes } from "../src/lib/cupom-robo.server";
afterEach(() => vi.clearAllMocks());
function banco(falhar?: string, candidatos: unknown[] = []) {
  const writes: any[] = [];
  const db: any = { rpc: async () => ({ data: true, error: falhar === "lock" ? { message: "lock negado" } : null }), from(table: string) {
    let op = "read";
    const q: any = {};
    for (const k of ["select", "eq", "order", "range", "not", "limit", "maybeSingle"]) q[k] = () => q;
    for (const k of ["insert", "upsert"]) q[k] = (payload: unknown) => { op = k; writes.push({ table, payload }); return q; };
    q.then = (resolve: any) => resolve({ data: table === "robo_pausas" ? null : table === "frota_abastecimentos" ? candidatos : [], error: table === falhar ? { message: "synthetic failure" } : null });
    return q;
  } };
  return { db, writes };
}
it("falha de lock não vira ocupado", async () => {
  await expect(lerCuponsPendentes(banco("lock").db)).rejects.toThrow("lock negado");
  expect(finalizar).not.toHaveBeenCalled();
});
it("erro na seleção termina erro em vez de ok", async () => {
  await expect(lerCuponsPendentes(banco("frota_abastecimentos").db)).rejects.toThrow("synthetic failure");
  expect(finalizar.mock.calls.at(-1)?.[2]).toBe("erro");
});
it("erro no histórico de feitos falha fechado", async () => {
  await expect(lerCuponsPendentes(banco("abastecimento_cupom_leituras").db)).rejects.toThrow("synthetic failure");
  expect(ia).not.toHaveBeenCalled();
  expect(finalizar.mock.calls.at(-1)?.[2]).toBe("erro");
});
it("erro de gravar rodada não vira sucesso", async () => {
  await expect(lerCuponsPendentes(banco("robo_cupom_rodadas").db)).rejects.toThrow("registrar a rodada");
  expect(finalizar.mock.calls.at(-1)?.[2]).toBe("erro");
});
it("erro de registrar leitura conta parcial", async () => {
  const { db } = banco("abastecimento_cupom_leituras", [{ id: "x", foto_cupom: "a.heic" }]);
  // Primeira consulta do histórico precisa passar; a escrita deve falhar.
  const original = db.from;
  db.from = (table: string) => {
    if (table !== "abastecimento_cupom_leituras") return original(table);
    let write = false;
    const q: any = {};
    for (const k of ["select", "order", "range"]) q[k] = () => q;
    q.upsert = () => { write = true; return q; };
    q.then = (resolve: any) => resolve({ data: [], error: write ? { message: "negado" } : null });
    return q;
  };
  expect((await lerCuponsPendentes(db)).status).toBe("parcial");
  expect(finalizar.mock.calls.at(-1)?.[2]).toBe("parcial");
});
it("erro de finalizar é propagado", async () => {
  finalizar.mockRejectedValueOnce(new Error("final negado"));
  await expect(lerCuponsPendentes(banco().db)).rejects.toThrow("final negado");
});
