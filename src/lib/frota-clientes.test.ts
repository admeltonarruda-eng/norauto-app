import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { executarDiagnosticoPowerFleet } from "./powerfleet-diagnostico.server";
import { consultaBlueFleet } from "./bluefleet-api-contrato";
import { esperaPowerFleet } from "./powerfleet-monitor";
const credenciais = { POWERFLEET_CLIENT_ID: "client-test", POWERFLEET_CLIENT_SECRET: "SYNTHETIC_PRIVATE", POWERFLEET_USUARIO: "test-user", POWERFLEET_SENHA: "test-password", POWERFLEET_REGIAO: "us" };
const token = () => Response.json({ access_token: "synthetic-token", expires_in: 3600, token_type: "Bearer" });
let mock: ReturnType<typeof vi.fn<typeof fetch>>;
function fila(...respostas: (Response | Error)[]) {
  mock.mockImplementation(async () => {
    const r = respostas.shift();
    if (!r) throw new Error("Unexpected fetch");
    if (r instanceof Error) throw r;
    return r;
  });
}
beforeEach(() => {
  vi.resetModules();
  mock = vi.fn<typeof fetch>(async () => { throw new Error("Unexpected fetch"); });
  vi.stubGlobal("fetch", mock);
  for (const [k, v] of Object.entries(credenciais)) vi.stubEnv(k, v);
  vi.stubEnv("BLUEFLEET_ENV", "sandbox"); vi.stubEnv("BLUEFLEET_CLIENT_ID", "test-bf"); vi.stubEnv("BLUEFLEET_CLIENT_SECRET", "SYNTHETIC_PRIVATE");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("diagnóstico PF: evidência, não falso positivo", () => {
  test.each([500, 429, 403])("HTTP %i não comprova credenciais", async (status) => {
    fila(Response.json({}), Response.json({ error: "invalid_grant", error_description: "SYNTHETIC_PRIVATE" }, { status }));
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas.filter((e) => e.ok).map((e) => e.etapa)).not.toContain("4. Client ID e Client Secret");
    expect(r.etapas.at(-1)).toMatchObject({ ok: false, status });
    expect(JSON.stringify(r)).not.toContain("SYNTHETIC_PRIVATE");
    expect(mock).toHaveBeenCalledTimes(2);
  });
  test.each(["invalid_client", "invalid_grant", "invalid_scope", "unauthorized_client"])("OAuth %s é código seguro", async (codigo) => {
    fila(Response.json({}), Response.json({ error: codigo, error_description: "SYNTHETIC_PRIVATE" }, { status: 400 }));
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas.at(-1)).toMatchObject({ ok: false, status: 400, codigo });
    expect(r.etapas.some((e) => e.etapa.startsWith("4.") && e.ok)).toBe(false);
  });
  test.each([{}, { access_token: "" }, { access_token: 7 }, { access_token: "bad\r\nheader" }, { access_token: "ok", expires_in: -1 }, { access_token: "ok", expires_in: "3600" }, { access_token: "ok", token_type: "MAC" }])("token inválido não vira sucesso %#", async (j) => {
    fila(Response.json({}), Response.json(j));
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas.at(-1)).toMatchObject({ ok: false, status: 502 });
    expect(mock).toHaveBeenCalledTimes(2);
  });
  test.each(["<html>SYNTHETIC_PRIVATE</html>", "{}", "null", "[null]", "[12]", ""])("dados incompatíveis falham %#", async (texto) => {
    fila(Response.json({}), token(), new Response(texto));
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas.at(-1)).toMatchObject({ ok: false, status: 502, codigo: "resposta_invalida" });
    expect(JSON.stringify(r)).not.toContain("SYNTHETIC_PRIVATE");
  });
  test("array vazio é um sucesso válido", async () => {
    fila(Response.json({}), token(), Response.json([]));
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas).toHaveLength(6); expect(r.etapas.every((e) => e.ok)).toBe(true);
    expect(r.etapas.at(-1)?.detalhe).toContain("0 organização");
    expect(JSON.stringify(r)).not.toContain("synthetic-token");
  });
  test.each([new DOMException("SYNTHETIC_PRIVATE", "TimeoutError"), new Error("SYNTHETIC_PRIVATE")])("rede/timeout são seguros %#", async (e) => {
    fila(Response.json({}), e);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock);
    expect(r.etapas.at(-1)).toMatchObject({ ok: false, status: 504 });
    expect(JSON.stringify(r)).not.toContain("SYNTHETIC_PRIVATE");
  });
  test("429 estruturado aciona espera, outros status não", () => {
    expect(esperaPowerFleet(429)).toBe(65 * 60_000); expect(esperaPowerFleet(403)).toBe(0); expect(esperaPowerFleet()).toBe(0);
  });
});

describe("BF GET e OAuth seguros", () => {
  test.each(["POST", "PUT", "PATCH", "DELETE"])("nega %s antes do fetch", async (metodo) => {
    const bf = await import("./bluefleet-api.server");
    expect(consultaBlueFleet.safeParse({ metodo, path: "/vehicle" }).success).toBe(false);
    await expect(bf.chamarApi(metodo, "/vehicle")).rejects.toMatchObject({ status: 400 }); expect(mock).not.toHaveBeenCalled();
  });
  test.each(["https://evil.test", "//evil.test", "/vehicle/1", "/vehicle?Count=1", "/vehicle#x", "/vehicle/../contract", "/%76ehicle", "/vehicle\\x"])("nega caminho %s", async (path) => {
    const bf = await import("./bluefleet-api.server");
    await expect(bf.chamarApi("GET", path)).rejects.toMatchObject({ status: 400 }); expect(mock).not.toHaveBeenCalled();
  });
  test.each([{ Unknown: "x" }, { Count: "0" }, { Count: "1001" }, { Offset: "-1" }, { StartDate: "2026-02-30" }])("nega query inválida %#", async (query) => {
    const bf = await import("./bluefleet-api.server");
    await expect(bf.chamarApi("GET", "/financial-entry", query as unknown as Record<string, string>)).rejects.toMatchObject({ status: 400 }); expect(mock).not.toHaveBeenCalled();
  });
  test("body inclusive null e campo extra são negados", async () => {
    const bf = await import("./bluefleet-api.server");
    await expect(bf.chamarApi("GET", "/vehicle", {}, null)).rejects.toMatchObject({ status: 400 });
    expect(consultaBlueFleet.safeParse({ metodo: "GET", path: "/vehicle", body: undefined }).success).toBe(false);
    expect(mock).not.toHaveBeenCalled();
  });
  test.each(["/financial-entry", "/financial-invoice", "/vehicle", "/contract-item/search", "/contract-item-request/search"])("GET %s preservado", async (path) => {
    const bf = await import("./bluefleet-api.server"); fila(token(), Response.json({ data: [] }));
    expect(await bf.chamarApi("GET", path, { Offset: "0", Count: "100" })).toMatchObject({ status: 200, json: { data: [] } });
    expect(mock.mock.calls[1][1]).toMatchObject({ method: "GET", redirect: "error" });
  });
  test("erros OAuth e API não expõem texto nem logs", async () => {
    const log = vi.spyOn(console, "error"); const bf = await import("./bluefleet-api.server");
    fila(Response.json({ error: "invalid_client", error_description: "SYNTHETIC_PRIVATE" }, { status: 401 }));
    await expect(bf.obterToken()).rejects.toMatchObject({ status: 401, codigo: "invalid_client" });
    fila(token(), new Response("SYNTHETIC_PRIVATE", { status: 500 }));
    expect(JSON.stringify(await bf.chamarApi("GET", "/vehicle"))).not.toContain("SYNTHETIC_PRIVATE"); expect(log).not.toHaveBeenCalled();
  });
  test.each(["{}", "<html>SYNTHETIC_PRIVATE</html>", '{"access_token":"ok","expires_in":0}'])("token BF malformado não cacheia %#", async (texto) => {
    const bf = await import("./bluefleet-api.server"); fila(new Response(texto), token());
    await expect(bf.obterToken()).rejects.toMatchObject({ status: 502 });
    expect((await bf.obterToken()).token).toBe("synthetic-token"); expect(mock).toHaveBeenCalledTimes(2);
  });
  test("cache muda ao trocar credencial e deduplica logins concorrentes", async () => {
    const bf = await import("./bluefleet-api.server"); fila(token());
    await Promise.all([bf.obterToken(), bf.obterToken()]); await bf.obterToken(); expect(mock).toHaveBeenCalledTimes(1);
    vi.stubEnv("BLUEFLEET_CLIENT_SECRET", "other-test"); fila(token()); await bf.obterToken(); expect(mock).toHaveBeenCalledTimes(2);
  });
  test("401 BF renova uma só vez", async () => {
    const bf = await import("./bluefleet-api.server"); fila(token(), new Response("private", { status: 401 }), token(), new Response("private", { status: 401 }));
    expect(await bf.chamarApi("GET", "/vehicle")).toMatchObject({ status: 401 }); expect(mock).toHaveBeenCalledTimes(4);
  });
});

describe("PF importador lossless + transporte compartilhado", () => {
  test("401 renova uma vez e preserva int64 e corpo EntityIds sem arredondar", async () => {
    const { lerPowerFleet } = await import("./telemetria-importacao.server");
    fila(token(), new Response("private", { status: 401 }), token(), new Response('[{"EventId":9223372036854775807}]'));
    const path = "/api/events/assets/from/20261201000000/to/20261201235959";
    expect(await lerPowerFleet(path, ["9223372036854775807"])).toEqual([{ EventId: "9223372036854775807" }]);
    expect(mock).toHaveBeenCalledTimes(4); expect(mock.mock.calls[3][1]!.body).toBe('{"EntityIds":[9223372036854775807]}');
  });
  test.each([401, 403, 429, 500])("erro HTTP %i mantém status estruturado e sem corpo", async (status) => {
    const { lerPowerFleet } = await import("./telemetria-importacao.server");
    fila(token(), new Response("SYNTHETIC_PRIVATE", { status }), ...(status === 401 ? [token(), new Response("SYNTHETIC_PRIVATE", { status })] : []));
    await expect(lerPowerFleet("/api/organisationgroups")).rejects.toMatchObject({ status, codigo: "http" }); expect(mock).toHaveBeenCalledTimes(status === 401 ? 4 : 2);
  });
  test("normalização no cliente e diagnóstico é a mesma", async () => {
    const pf = await import("./powerfleet-api.server");
    const c = Object.fromEntries(Object.entries(credenciais).map(([k, v]) => [k, ` ${v.toUpperCase()} `]));
    fila(token()); await pf.autenticarPowerFleet(c, mock);
    const chamadaCliente = mock.mock.calls[0]; mock.mockClear(); fila(Response.json({}), token(), Response.json([]));
    expect((await executarDiagnosticoPowerFleet(c, mock)).etapas.every((e) => e.ok)).toBe(true);
    expect(mock.mock.calls[1][0]).toBe(chamadaCliente[0]); expect(mock.mock.calls[1][1]!.body).toBe(chamadaCliente[1]!.body); expect(mock.mock.calls[1][1]!.headers).toEqual(chamadaCliente[1]!.headers);
  });
  test.each(["<html>SYNTHETIC_PRIVATE</html>", "{}", ""])("importador rejeita dados incompatíveis %#", async (texto) => {
    const { lerPowerFleet } = await import("./telemetria-importacao.server"); fila(token(), new Response(texto));
    await expect(lerPowerFleet("/api/organisationgroups")).rejects.toMatchObject({ status: 502, codigo: "resposta_invalida" });
  });
  test("importador preserva array vazio e nega ID injetado antes do fetch", async () => {
    const { lerPowerFleet } = await import("./telemetria-importacao.server");
    await expect(lerPowerFleet("/api/events/assets/from/20261201000000/to/20261201235959", ["1],\"x\":1"])).rejects.toMatchObject({ status: 400 }); expect(mock).not.toHaveBeenCalled();
    fila(token(), Response.json([])); expect(await lerPowerFleet("/api/organisationgroups")).toEqual([]);
  });
});

describe("transporte: falhas seguras e cache PF", () => {
  test.each(["bf", "pf"])("%s não devolve HTML200 como dados", async (cliente) => {
    fila(token(), new Response("<html>SYNTHETIC_PRIVATE</html>"));
    const api = cliente === "bf" ? await import("./bluefleet-api.server") : await import("./powerfleet-api.server");
    await expect(api.chamarApi("GET", cliente === "bf" ? "/vehicle" : "/api/organisationgroups")).rejects.toMatchObject({ status: 502 });
  });
  test.each(["bf", "pf"])("%s rede e timeout sem texto arbitrário", async (cliente) => {
    const api = cliente === "bf" ? await import("./bluefleet-api.server") : await import("./powerfleet-api.server");
    for (const e of [new Error("SYNTHETIC_PRIVATE"), new DOMException("SYNTHETIC_PRIVATE", "TimeoutError")]) {
      fila(e);
      try { await api.obterToken(true); throw new Error("Expected refusal"); }
      catch (err) { expect(err).toMatchObject({ status: 504 }); expect((err as Error).message).not.toContain("SYNTHETIC_PRIVATE"); }
    }
  });
  test("PF cache é invalidado por senha/usuário e região normalizados", async () => {
    const pf = await import("./powerfleet-api.server"); fila(token());
    await Promise.all([pf.obterToken(), pf.obterToken()]); await pf.obterToken(); expect(mock).toHaveBeenCalledTimes(1);
    vi.stubEnv("POWERFLEET_SENHA", "new-test-password"); fila(token()); await pf.obterToken(); expect(mock).toHaveBeenCalledTimes(2);
    vi.stubEnv("POWERFLEET_REGIAO", " UK "); fila(token()); expect((await pf.obterToken()).regiao).toBe("uk"); expect(mock).toHaveBeenCalledTimes(3);
  });
  test("token PF malformado não é cacheado e corpo bruto não é logado", async () => {
    const pf = await import("./powerfleet-api.server"); const log = vi.spyOn(console, "error");
    fila(Response.json({ error_description: "SYNTHETIC_PRIVATE" }), token());
    await expect(pf.obterToken()).rejects.toMatchObject({ status: 502, codigo: "oauth_invalido" });
    expect((await pf.obterToken()).token).toBe("synthetic-token"); expect(mock).toHaveBeenCalledTimes(2); expect(log).not.toHaveBeenCalled();
  });
});
