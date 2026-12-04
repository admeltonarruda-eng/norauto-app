// Server-only OAuth client. Fixed origins; read-only endpoint contract.
import { consultaBlueFleet } from "./bluefleet-api-contrato";
import { criarCacheOAuth, erroOAuth, FrotaApiErro, jsonSeguro, requisitarSeguro, textoSeguro, validarToken, type CodigoApi } from "./frota-api-http.server";
const URLS = {
  sandbox: { api: "https://api.qa.bluefleet.com.br", token: "https://auth.qa.bluefleet.com.br/connect/token" },
  production: { api: "https://api.bluefleet.com.br", token: "https://auth.bluefleet.com.br/connect/token" },
} as const;
type Amb = keyof typeof URLS;
export class BlueFleetErro extends FrotaApiErro {
  constructor(status: number, codigo: CodigoApi) { super(status, codigo, "Blue Fleet"); }
}
const erro = (status: number, codigo: CodigoApi) => new BlueFleetErro(status, codigo);
const cache = criarCacheOAuth();
export function ambiente(): Amb {
  const e = (process.env.BLUEFLEET_ENV ?? "").trim().toLowerCase();
  if (e !== "sandbox" && e !== "production") throw erro(500, "configuracao");
  return e;
}
export async function obterToken(forcar = false) {
  const env = ambiente();
  const id = process.env.BLUEFLEET_CLIENT_ID?.trim(), sec = process.env.BLUEFLEET_CLIENT_SECRET?.trim();
  if (!id || !sec) throw erro(500, "configuracao");
  const token = await cache([env, id, sec], forcar, async () => {
    const res = await requisitarSeguro(URLS[env].token, {
      method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${sec}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials",
    }, erro, fetch, 10_000);
    const texto = await textoSeguro(res, erro);
    if (!res.ok) throw erroOAuth(res.status, texto, erro);
    return validarToken(jsonSeguro(texto, erro), erro);
  });
  return { ...token, env };
}
export function pathSeguro(p: string) {
  return consultaBlueFleet.safeParse({ metodo: "GET", path: p }).success;
}
export async function chamarApi(metodo: string, path: string, query?: Record<string, string>, body?: unknown) {
  if (body !== undefined || !consultaBlueFleet.safeParse({ metodo, path, query }).success) throw erro(400, "entrada_invalida");
  const url = new URL(path, URLS[ambiente()].api);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  const vai = async (forcar: boolean) => {
    const { token } = await obterToken(forcar);
    return requisitarSeguro(url.toString(), { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, erro, fetch, 10_000);
  };
  let res = await vai(false);
  if (res.status === 401) res = await vai(true);
  if (!res.ok) return { status: res.status, json: { erro: erro(res.status, "http").message, codigo: "http" } };
  const json = jsonSeguro(await textoSeguro(res, erro), erro);
  if (!json || typeof json !== "object") throw erro(502, "resposta_invalida");
  return { status: res.status, json };
}
