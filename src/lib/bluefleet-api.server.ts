// Cliente da API Blue Fleet (OAuth2 client credentials). Só no servidor: o segredo nunca vai ao navegador.
const URLS = {
  sandbox: { api: "https://api.qa.bluefleet.com.br", token: "https://auth.qa.bluefleet.com.br/connect/token" },
  production: { api: "https://api.bluefleet.com.br", token: "https://auth.bluefleet.com.br/connect/token" },
} as const;
type Amb = keyof typeof URLS;
const TIMEOUT = 10_000;
let cache: { token: string; exp: number; env: Amb } | null = null;

export class BlueFleetErro extends Error { constructor(public status: number, msg: string) { super(msg); } }

export function ambiente(): Amb {
  const e = (process.env["BLUEFLEET_ENV"] ?? "").trim().toLowerCase();
  if (e !== "sandbox" && e !== "production") throw new BlueFleetErro(500, "BLUEFLEET_ENV não configurado (use sandbox ou production).");
  return e;
}

async function comTempo(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) }); }
  catch (e) {
    const nome = (e as Error)?.name;
    const msg = nome === "TimeoutError" || nome === "AbortError" ? "A Blue Fleet não respondeu em 10 segundos." : "Não foi possível conectar à Blue Fleet (erro de rede).";
    console.error("[bluefleet] falha de rede:", nome);
    throw new BlueFleetErro(504, msg);
  }
}

export async function obterToken(forcar = false): Promise<{ token: string; expiresIn: number; env: Amb }> {
  const env = ambiente();
  const agora = Date.now();
  if (!forcar && cache && cache.env === env && cache.exp - agora > 5 * 60_000) return { token: cache.token, expiresIn: Math.floor((cache.exp - agora) / 1000), env };
  const id = process.env["BLUEFLEET_CLIENT_ID"], sec = process.env["BLUEFLEET_CLIENT_SECRET"];
  if (!id || !sec) throw new BlueFleetErro(500, "Credenciais da Blue Fleet não cadastradas.");
  const res = await comTempo(URLS[env].token, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${id}:${sec}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: "grant_type=client_credentials",
  });
  const txt = await res.text();
  if (!res.ok) {
    let msg = txt.slice(0, 500);
    try { const j = JSON.parse(txt); msg = j.error_description ?? j.error ?? j.message ?? msg; } catch { /* texto puro */ }
    console.error("[bluefleet] token recusado:", res.status, msg);
    throw new BlueFleetErro(res.status, msg || `HTTP ${res.status}`);
  }
  const j = JSON.parse(txt) as { access_token: string; expires_in?: number };
  const exp = agora + (j.expires_in ?? 3600) * 1000;
  cache = { token: j.access_token, exp, env };
  return { token: j.access_token, expiresIn: j.expires_in ?? 3600, env };
}

/** path relativo ("/x"); nunca URL absoluta (evita SSRF). */
export function pathSeguro(p: string): boolean {
  return p.startsWith("/") && !p.startsWith("//") && !/^\/*[a-z]+:/i.test(p) && !p.includes("\\") && !p.includes("..");
}

export async function chamarApi(metodo: string, path: string, query?: Record<string, string>, body?: unknown) {
  if (!pathSeguro(path)) throw new BlueFleetErro(400, "Caminho inválido.");
  const env = ambiente();
  const url = new URL(URLS[env].api + path);
  if (url.origin !== new URL(URLS[env].api).origin) throw new BlueFleetErro(400, "Caminho inválido.");
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  const vai = async (forcar: boolean) => {
    const { token } = await obterToken(forcar);
    return comTempo(url.toString(), {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  };
  let res = await vai(false);
  if (res.status === 401) { cache = null; res = await vai(true); }
  const txt = await res.text();
  let json: unknown = null;
  try { json = txt ? JSON.parse(txt) : null; } catch { json = { texto: txt.slice(0, 2000) }; }
  if (!res.ok) console.error("[bluefleet] api:", metodo, path, res.status);
  return { status: res.status, json };
}
