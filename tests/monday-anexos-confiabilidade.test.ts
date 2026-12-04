import { afterEach, expect, it, vi } from "vitest";
import { importarCuponsMonday } from "../src/lib/monday-anexos.server";
import { conferirEtapaCupons } from "../src/lib/monday-cupons-resultado";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function banco({ ocupado = false, vinculoErro = false, quantidade = 1 } = {}) {
  const writes: string[] = [];
  const q: any = {};
  for (const k of ["select", "eq", "is", "not", "order", "in"]) q[k] = () => q;
  let tabela = "", op = "";
  q.limit = async () => ({ data: Array.from({ length: quantidade }, (_, i) => ({ id: `row${i}`, origem_id: "123" })), error: null });
  q.update = () => { writes.push(tabela); op = "update"; return q; };
  q.then = (resolve: any) => resolve({ data: [{ id: "row0", name: "monday-sync" }], error: vinculoErro && tabela === "frota_abastecimentos" && op === "update" ? { message: "negado" } : null });
  const db: any = { from: (t: string) => { tabela = t; op = ""; return q; }, rpc: async () => ({ data: !ocupado, error: null }), storage: { from: () => ({ upload: async () => { writes.push("storage"); return { error: null }; } }) } };
  return { db, writes };
}
function resposta(payload: unknown, status = 200) {
  vi.stubEnv("MONDAY_API_TOKEN", "synthetic");
  const fetcher = vi.fn(async () => Response.json(payload, { status }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
it.each(["ignorado", "erro"] as const)("não inicia etapa para status %s", async status => {
  const importar = vi.fn();
  await conferirEtapaCupons({ status }, importar, vi.fn());
  expect(importar).not.toHaveBeenCalled();
});
it("recusa HTTP403 sem expor corpo", async () => {
  resposta({ errors: [{ message: "private response" }] }, 403);
  await expect(importarCuponsMonday(banco().db, 60, true)).rejects.toThrow("HTTP 403");
});
it.each([{ errors: [{ message: "private" }] }, {}, { data: { items: null } }])("recusa GraphQL inválido", async payload => {
  resposta(payload);
  await expect(importarCuponsMonday(banco().db, 60, true)).rejects.toThrow("GraphQL");
});
it("item solicitado ausente conta falha", async () => {
  resposta({ data: { items: [] } });
  expect((await importarCuponsMonday(banco().db, 60, true)).falhas).toBe(1);
});
it("token ausente impede reserva, rede e escrita", async () => {
  const f = resposta({}); vi.stubEnv("MONDAY_API_TOKEN", "");
  const { db, writes } = banco();
  await expect(importarCuponsMonday(db)).rejects.toThrow("não configurada");
  expect(f).not.toHaveBeenCalled(); expect(writes).toEqual([]);
});
it("cabeçalho usa token validado sem alterar o contrato Monday", async () => {
  const f = resposta({ data: { items: [] } });
  await importarCuponsMonday(banco().db, 60, true);
  expect(f).toHaveBeenCalledWith("https://api.monday.com/v2", expect.objectContaining({
    method: "POST", headers: { Authorization: "synthetic", "Content-Type": "application/json", "API-Version": "2024-10" },
  }));
});
it("lease ocupado impede rede e escrita", async () => {
  const f = resposta({}); const { db, writes } = banco({ ocupado: true });
  await expect(importarCuponsMonday(db)).rejects.toThrow("andamento");
  expect(f).not.toHaveBeenCalled(); expect(writes).toEqual([]);
});
it("consulta manual libera lease ao falhar", async () => {
  resposta({}, 500); const { db, writes } = banco();
  await expect(importarCuponsMonday(db)).rejects.toThrow("HTTP 500");
  expect(writes).toEqual(["automation_locks"]);
});
it("falha de vínculo não conta anexo", async () => {
  const f = resposta({ data: { items: [{ id: "123", assets: [{ id: "a", name: "cupom.jpg", public_url: "https://example.test/a" }] }] } });
  f.mockImplementationOnce(async () => Response.json({ data: { items: [{ id: "123", assets: [{ id: "a", name: "cupom.jpg", public_url: "https://example.test/a" }] }] } })).mockImplementationOnce(async () => new Response("synthetic"));
  const r = await importarCuponsMonday(banco({ vinculoErro: true }).db, 60, true);
  expect(r.falhas).toBe(1); expect(r.anexados).toBe(0);
});
it("lote truncado sinaliza parcial", async () => {
  resposta({ data: { items: [{ id: "123", assets: [] }] } });
  const r = await importarCuponsMonday(banco({ quantidade: 3 }).db, 2, true);
  expect(r.pendentes).toBe(1);
  expect((await conferirEtapaCupons({ status: "ok" }, async () => r, vi.fn())).status).toBe("parcial");
});
