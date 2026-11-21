import { describe, expect, test } from "bun:test";
import { buscarTodas } from "./buscar-todas";

describe("classificações financeiras paginadas", () => {
  test("classificação na segunda página é lida", async () => {
    const linhas = Array.from({ length: 1001 }, (_, i) => ({ origem_id: `o${i}`, conta_codigo: i === 1000 ? "DECISIVA" : "X" }));
    const r = await buscarTodas(async (de, ate) => ({ data: linhas.slice(de, ate + 1), error: null }));
    expect(r.find((x) => x.origem_id === "o1000")?.conta_codigo).toBe("DECISIVA");
  });
  test("erro em página posterior não entrega leitura parcial", async () => {
    const r = buscarTodas(async (de) => de === 0 ? { data: Array(1000).fill({}), error: null } : { data: null, error: { message: "falha p2" } });
    await expect(r).rejects.toThrow("falha p2");
  });
});
