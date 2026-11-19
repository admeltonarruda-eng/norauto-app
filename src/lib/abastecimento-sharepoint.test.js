import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { sincronizarPlanilhaAbastecimento } from "./abastecimento-sharepoint.server";

// O robô lia a aba principal e depois a aba extra, uma atrás da outra: o tempo somado passava
// do que o agendador espera. As duas leituras agora saem juntas.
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

describe("leitura da planilha de abastecimento", () => {
  test("a leitura das duas abas não espera uma pela outra", async () => {
    const abertas = [];
    let liberar;
    const porta = new Promise((r) => { liberar = r; });
    globalThis.fetch = async (url) => {
      // Consulta da versão do arquivo (antes das abas) responde na hora.
      if (!String(url).includes("/worksheets/")) return Response.json({ lastModifiedDateTime: "2026-11-19T00:00:00Z", eTag: "v1" });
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

describe("planilha sem alterações", () => {
  const cadeiaV = () => new Proxy(function () {}, {
    get: (_t, prop) => (prop === "then" ? (resolve) => resolve({ data: { id: "e1", origem_versao: "2026-11-19T00:00:00Z|v1" }, error: null }) : cadeiaV()),
    apply: () => cadeiaV(),
  });
  const dbV = { rpc: async () => ({ data: true, error: null }), from: () => cadeiaV() };
  test("automático com o mesmo arquivo encerra sem baixar as abas", async () => {
    const abas = [];
    globalThis.fetch = async (url) => {
      if (String(url).includes("/worksheets/")) abas.push(String(url));
      return Response.json({ lastModifiedDateTime: "2026-11-19T00:00:00Z", eTag: "v1" });
    };
    const r = await sincronizarPlanilhaAbastecimento(dbV, "automatico", null);
    expect(r.sem_alteracoes).toBe(true);
    expect(abas.length).toBe(0);
  });
  test("manual sempre lê as abas, mesmo sem alteração", async () => {
    const abas = [];
    globalThis.fetch = async (url) => {
      if (String(url).includes("/worksheets/")) { abas.push(String(url)); return Response.json({ address: "A1:T2", values: [] }); }
      return Response.json({ lastModifiedDateTime: "2026-11-19T00:00:00Z", eTag: "v1" });
    };
    await sincronizarPlanilhaAbastecimento(dbV, "manual", null).catch(() => {});
    expect(abas.length).toBeGreaterThan(0);
  });
});
