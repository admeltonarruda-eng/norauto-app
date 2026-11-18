import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { SemResposta, grafar } from "./sharepoint-grafo.server";

// Uma chamada ao Graph que não responde prendia a execução do robô e travava a hora seguinte.
const original = globalThis.fetch;

beforeEach(() => {
  process.env.LOVABLE_API_KEY = "lov-teste";
  process.env.MICROSOFT_SHAREPOINT_API_KEY = "sp-teste";
});
afterEach(() => {
  globalThis.fetch = original;
});

const semResposta = () => { const e = new Error("sem resposta"); e.name = "TimeoutError"; return e; };

describe("chamada ao Graph", () => {
  test("sai com um prazo marcado em cada tentativa", async () => {
    const opções = [];
    globalThis.fetch = async (_u, opts) => { opções.push(opts); throw semResposta(); };
    await expect(grafar("/drives/x", "BASE_ABASTECIMENTO")).rejects.toThrow("interrompida");
    expect(opções).toHaveLength(2);
    for (const o of opções) expect(o?.signal).toBeInstanceOf(AbortSignal);
  });

  test("tenta de novo quando o SharePoint pede espera", async () => {
    let n = 0;
    globalThis.fetch = async () => {
      n++;
      if (n === 1) return new Response("devagar", { status: 429 });
      return Response.json({ values: [[1]] });
    };
    await expect(grafar("/drives/x")).resolves.toEqual({ values: [[1]] });
    expect(n).toBe(2);
  });

  test("não insiste quando o acesso é recusado", async () => {
    let n = 0;
    globalThis.fetch = async () => { n++; return new Response("fora", { status: 403 }); };
    await expect(grafar("/drives/x")).rejects.toThrow("recusou o acesso");
    expect(n).toBe(1);
  });

  test("o erro de demora é do tipo que vale repetir", async () => {
    globalThis.fetch = async () => { throw semResposta(); };
    await expect(grafar("/drives/x")).rejects.toBeInstanceOf(SemResposta);
  });
});
