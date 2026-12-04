// Server-only Power Fleet client. Credentials and parsing shared with the diagnostic.
import { criarCacheOAuth, erroOAuth, FrotaApiErro, jsonSeguro, requisitarSeguro, textoSeguro, validarToken, type CodigoApi } from "./frota-api-http.server";
const REGIOES = ["us", "uk", "za", "au", "ent", "om", "alg"] as const;
type Regiao = (typeof REGIOES)[number];
export class PowerFleetErro extends FrotaApiErro {
  constructor(status: number, codigo: CodigoApi) { super(status, codigo, "Power Fleet"); }
}
export const erroPowerFleet = (status: number, codigo: CodigoApi) => new PowerFleetErro(status, codigo);
export function regiao(credenciais: Record<string, string | undefined> = process.env): Regiao {
  const r = (credenciais.POWERFLEET_REGIAO ?? "").trim().toLowerCase() as Regiao;
  if (!REGIOES.includes(r)) throw erroPowerFleet(500, "configuracao");
  return r;
}
export function credenciaisPowerFleet(credenciais: Record<string, string | undefined> = process.env) {
  const r = regiao(credenciais);
  const [id, sec, usr, pwd] = ["CLIENT_ID", "CLIENT_SECRET", "USUARIO", "SENHA"].map((k) => (credenciais[`POWERFLEET_${k}`] ?? "").trim());
  if (!id || !sec || !usr || !pwd) throw erroPowerFleet(500, "configuracao");
  return { regiao: r, id, sec, usr, pwd };
}
export async function autenticarPowerFleet(credenciais: Record<string, string | undefined>, requisitar: typeof fetch = fetch, timeout = 15_000) {
  const { regiao: r, id, sec, usr, pwd } = credenciaisPowerFleet(credenciais);
  const res = await requisitarSeguro(`https://identity.${r}.mixtelematics.com/core/connect/token`, {
    method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${sec}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "password", username: usr, password: pwd, scope: "offline_access MiX.Integrate" }).toString(),
  }, erroPowerFleet, requisitar, timeout);
  const texto = await textoSeguro(res, erroPowerFleet);
  if (!res.ok) throw erroOAuth(res.status, texto, erroPowerFleet);
  return validarToken(jsonSeguro(texto, erroPowerFleet), erroPowerFleet);
}
const cache = criarCacheOAuth();
export async function obterToken(forcar = false) {
  const c = credenciaisPowerFleet();
  // Capture a snapshot: never key a token using credentials different from the ones sent.
  const env = { POWERFLEET_REGIAO: c.regiao, POWERFLEET_CLIENT_ID: c.id, POWERFLEET_CLIENT_SECRET: c.sec, POWERFLEET_USUARIO: c.usr, POWERFLEET_SENHA: c.pwd };
  return { ...await cache([c.regiao, c.id, c.sec, c.usr, c.pwd], forcar, () => autenticarPowerFleet(env)), regiao: c.regiao };
}
/** Shared authenticated transport; a second 401 is returned, never retried again. Raw success text supports lossless int64 parsing. */
export async function requisitarPowerFleet(metodo: string, path: string, body?: string) {
  if (!/^\/api\/[A-Za-z0-9/_-]+$/.test(path) || path.includes("..")) throw erroPowerFleet(400, "entrada_invalida");
  const vai = async (forcar: boolean) => {
    const { token, regiao: r } = await obterToken(forcar);
    return requisitarSeguro(`https://integrate.${r}.mixtelematics.com${path}`, { method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body } : {}),
    }, erroPowerFleet);
  };
  let res = await vai(false);
  if (res.status === 401) res = await vai(true);
  if (!res.ok) throw erroPowerFleet(res.status, "http");
  return { status: res.status, texto: await textoSeguro(res, erroPowerFleet) };
}
export async function chamarApi(metodo: string, path: string, body?: unknown) {
  const res = await requisitarPowerFleet(metodo, path, body === undefined ? undefined : JSON.stringify(body));
  const json = jsonSeguro(res.texto, erroPowerFleet);
  if (!Array.isArray(json) || !json.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))) throw erroPowerFleet(502, "resposta_invalida");
  return { status: res.status, json };
}
