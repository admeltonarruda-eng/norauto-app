// Cliente da API Power Fleet (Unity/MiX Integrate). OAuth2 "password": client id/secret + usuário/senha. Só no servidor.
const REGIOES = ["us", "uk", "za", "au", "ent", "om", "alg"] as const;
type Regiao = (typeof REGIOES)[number];
let cache: { token: string; exp: number; regiao: Regiao } | null = null;

export class PowerFleetErro extends Error { constructor(public status: number, msg: string) { super(msg); } }

export function regiao(): Regiao {
  const r = (process.env["POWERFLEET_REGIAO"] ?? "").trim().toLowerCase() as Regiao;
  if (!REGIOES.includes(r)) throw new PowerFleetErro(500, "POWERFLEET_REGIAO inválida (use us, uk, za, au, ent, om ou alg).");
  return r;
}
const apiBase = (r: Regiao) => `https://integrate.${r}.mixtelematics.com`;
const tokenUrl = (r: Regiao) => `https://identity.${r}.mixtelematics.com/core/connect/token`;

async function comTempo(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }); }
  catch { throw new PowerFleetErro(504, "A Power Fleet não respondeu (tempo esgotado ou erro de rede)."); }
}

export async function obterToken(forcar = false) {
  const r = regiao();
  const agora = Date.now();
  if (!forcar && cache && cache.regiao === r && cache.exp - agora > 5 * 60_000) return { token: cache.token, regiao: r, expiresIn: Math.floor((cache.exp - agora) / 1000) };
  const id = process.env["POWERFLEET_CLIENT_ID"], sec = process.env["POWERFLEET_CLIENT_SECRET"];
  const usr = process.env["POWERFLEET_USUARIO"], pwd = process.env["POWERFLEET_SENHA"];
  if (!id || !sec || !usr || !pwd) throw new PowerFleetErro(500, "Credenciais da Power Fleet incompletas.");
  const body = new URLSearchParams({ grant_type: "password", username: usr, password: pwd, scope: "offline_access MiX.Integrate" });
  const res = await comTempo(tokenUrl(r), {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${id}:${sec}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: body.toString(),
  });
  const txt = await res.text();
  if (!res.ok) {
    let msg = txt.slice(0, 500);
    try { const j = JSON.parse(txt); msg = j.error_description ?? j.error ?? msg; } catch { /* texto */ }
    console.error("[powerfleet] token recusado:", res.status, msg);
    throw new PowerFleetErro(res.status, msg || `HTTP ${res.status}`);
  }
  const j = JSON.parse(txt) as { access_token: string; expires_in?: number };
  cache = { token: j.access_token, exp: agora + (j.expires_in ?? 3600) * 1000, regiao: r };
  return { token: j.access_token, regiao: r, expiresIn: j.expires_in ?? 3600 };
}

export async function chamarApi(metodo: string, path: string, body?: unknown) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.includes("\\")) throw new PowerFleetErro(400, "Caminho inválido.");
  const r = regiao();
  const url = apiBase(r) + path;
  const vai = async (f: boolean) => {
    const { token } = await obterToken(f);
    return comTempo(url, { method: metodo, headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  };
  let res = await vai(false);
  if (res.status === 401) { cache = null; res = await vai(true); }
  const txt = await res.text();
  let json: unknown = null;
  try { json = txt ? JSON.parse(txt) : null; } catch { json = { texto: txt.slice(0, 2000) }; }
  return { status: res.status, json };
}
