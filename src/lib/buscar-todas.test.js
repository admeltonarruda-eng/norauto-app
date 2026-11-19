import { describe, expect, test } from "bun:test";
import { buscarTodas, buscarTodasEmLotes } from "./buscar-todas";

const fonte = (n) => Array.from({ length: n }, (_, i) => i);
const pag = (xs) => async (de, ate) => ({ data: xs.slice(de, ate + 1), error: null });
describe("buscarTodas", () => {
  test("junta mais de 1.000 linhas", async () => { expect((await buscarTodas(pag(fonte(2500)))).length).toBe(2500); });
  test("exatamente 1.000 busca a página seguinte vazia", async () => { expect((await buscarTodas(pag(fonte(1000)))).length).toBe(1000); });
  test("erro não vira lista vazia", async () => {
    await expect(buscarTodas(async () => ({ data: null, error: { message: "rls" } }))).rejects.toThrow("rls");
  });
  test("lotes paginados", async () => {
    const r = await buscarTodasEmLotes(["a", "b", "c"], 2, async (ids, de, ate) => ({ data: ids.flatMap((id) => fonte(700).map((i) => id + i)).slice(de, ate + 1), error: null }));
    expect(r.length).toBe(2100);
  });
});
