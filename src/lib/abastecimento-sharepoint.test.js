import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { graph, sincronizarPlanilhaAbastecimento } from "./abastecimento-sharepoint.server";

// A planilha é lida por chamadas ao Graph. Sem prazo, uma chamada que não responde deixa a
// execução "rodando" e trava a hora seguinte — foi o que prendeu 186 execuções.
const original = globalThis.fetch;

beforeEach(() => {
  process.env.LOVABLE_API_KEY = "lov-teste";
  process.env.MICROSOFT_SHAREPOINT_API_KEY = "sp-teste";
});
afterEach(() => {
  globalThis.fetch = original;
});

/** Objeto que aceita qualquer cadeia do cliente (from().insert().select().single()) e devolve um resultado vazio. */
const cadeia = () => new Proxy(function () {}, {
  get: (_t, prop) => (prop === "then" ? (resolve) => resolve({ data: { id: "e1" }, error: null }) : cadeia()),
  apply: () => cadeia(),
});
const db = { rpc: async () => ({ data: true, error: null }), from: () => cadeia() };

describe("leitura da planilha no SharePoint", () => {
  test("cada chamada ao Graph sai com um prazo marcado", async () => {
    let opções;
    globalThis.fetch = async (_url, opts) => {
      opções = opts;
      const e = new Error("sem resposta");
      e.name = "TimeoutError";
      throw e;
    };
    await expect(graph("/drives/x")).rejects.toThrow("interrompida");
    expect(opções?.signal).toBeInstanceOf(AbortSignal);
  });

  test("a leitura das duas abas não espera uma pela outra", async () => {
    const abertas = [];
    let liberar;
    const porta = new Promise((r) => { liberar = r; });
    globalThis.fetch = async (url) => {
      abertas.push(String(url));
      if (abertas.length >= 2) liberar();
      await porta;
      return Response.json({ address: "A1:T2", rowCount: 2, columnCount: 20, values: [] });
    };
    const p = sincronizarPlanilhaAbastecimento(db, "automatico", null).catch(() => {});
    const juntas = await Promise.race([porta.then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
    liberar();
    await p;
    expect(juntas).toBe(true);
    expect(abertas.length).toBeGreaterThanOrEqual(2);
  });
});
