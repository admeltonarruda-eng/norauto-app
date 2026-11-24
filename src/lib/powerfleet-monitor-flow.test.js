import { afterEach, describe, expect, mock, test } from "bun:test";

const envKeys = ["POWERFLEET_CLIENT_ID", "POWERFLEET_CLIENT_SECRET", "POWERFLEET_USUARIO", "POWERFLEET_SENHA", "POWERFLEET_REGIAO"];
const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
const originalFetch = globalThis.fetch;
const sends = [];
mock.module("./email-templates/send-email", () => ({ sendTemplateEmail: async (...args) => { sends.push(args); return { sent: true }; } }));
const { monitorarPowerFleet } = await import("./powerfleet-monitor.server");

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const k of envKeys) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; }
  sends.length = 0;
});

function database() {
  const writes = [];
  const db = { from(table) {
    let patch;
    const query = {
      upsert: () => Promise.resolve({ error: null }),
      update: (value) => { patch = value; writes.push({ table, value }); return query; },
      eq: () => query, lte: () => query, or: () => query, select: () => query,
      in: () => query, order: () => query, range: () => query,
      then: (resolve) => resolve({ error: null, data: table === "user_roles" ? [{ user_id: "synthetic-user" }] : table === "profiles" ? [{ email: "test@example.com" }] : patch ? [{ name: "powerfleet-monitor" }] : [] }),
    };
    return query;
  } };
  return { db, writes };
}

describe("fluxo do monitor Power Fleet", () => {
  test("falha na etapa 1 envia alerta e grava a etapa sem alterar frota", async () => {
    for (const k of envKeys) delete process.env[k];
    const { db, writes } = database();
    const r = await monitorarPowerFleet(db);
    expect(r.etapas.find((e) => !e.ok)?.etapa).toBe("1. Credenciais cadastradas");
    expect(r.enviados).toBe(1);
    expect(sends).toHaveLength(1);
    expect(writes.at(-1)?.value.last_status).toBe("erro");
    expect(writes.at(-1)?.value.last_result.etapas[0]?.ok).toBe(false);
    expect(writes.every((w) => w.table === "automation_locks")).toBe(true);
  });
  test("sucesso grava seis etapas e não envia aviso de falha", async () => {
    for (const k of envKeys) process.env[k] = "synthetic-value";
    process.env.POWERFLEET_REGIAO = "us";
    const responses = [Response.json({}), Response.json({ access_token: "synthetic-token" }), Response.json([{}])];
    globalThis.fetch = async () => {
      const r = responses.shift();
      if (!r) throw new Error("Unexpected request");
      return r;
    };
    const { db, writes } = database();
    const r = await monitorarPowerFleet(db);
    expect(r.etapas).toHaveLength(6);
    expect(r.enviados).toBe(0);
    expect(sends).toHaveLength(0);
    expect(writes.at(-1)?.value.last_status).toBe("ok");
    expect(JSON.stringify(writes)).not.toContain("synthetic-token");
  });
});