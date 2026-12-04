import { createHash } from "node:crypto";

export type CodigoApi = "http" | "invalid_client" | "unauthorized_client" | "invalid_grant" | "invalid_scope" | "oauth_invalido" | "resposta_invalida" | "timeout" | "rede" | "configuracao" | "entrada_invalida";
export class FrotaApiErro extends Error {
  constructor(public status: number, public codigo: CodigoApi, fornecedor: string) {
    super(`${fornecedor}: ${codigo === "http" ? `HTTP ${status}.` : {
      invalid_client: "Client ID/Secret recusados.", unauthorized_client: "Cliente não autorizado.",
      invalid_grant: "Usuário/senha recusados ou sem acesso à API.", invalid_scope: "Escopo não autorizado.",
      oauth_invalido: "Resposta de autenticação inválida.", resposta_invalida: "Formato de resposta não reconhecido.",
      timeout: "Tempo de resposta esgotado.", rede: "Não foi possível conectar (erro de rede).",
      configuracao: "Configuração incompleta ou inválida.", entrada_invalida: "Consulta não permitida.",
    }[codigo]}`);
    this.name = "FrotaApiErro";
  }
}
export type ErroFactory = (status: number, codigo: CodigoApi) => FrotaApiErro;
export async function requisitarSeguro(url: string, init: RequestInit, erro: ErroFactory, requisitar: typeof fetch = fetch, timeout = 15_000) {
  try { return await requisitar(url, { ...init, redirect: "error", signal: AbortSignal.timeout(timeout) }); }
  catch (e) { throw erro(504, (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError" ? "timeout" : "rede"); }
}
export async function textoSeguro(res: Response, erro: ErroFactory) {
  try { return await res.text(); } catch { throw erro(502, "resposta_invalida"); }
}
export function jsonSeguro(texto: string, erro: ErroFactory): unknown {
  try { return JSON.parse(texto); } catch { throw erro(502, "resposta_invalida"); }
}
export function erroOAuth(status: number, texto: string, erro: ErroFactory) {
  let codigo: CodigoApi = "http";
  // Only documented OAuth codes on authentication failures are evidence. 429/5xx are never credential verdicts.
  if (status === 400 || status === 401 || status === 403) {
    try {
      const valor = JSON.parse(texto)?.error;
      if (["invalid_client", "unauthorized_client", "invalid_grant", "invalid_scope"].includes(valor)) codigo = valor;
    } catch { /* No provider text is propagated. */ }
  }
  return erro(status, codigo);
}
export function validarToken(valor: unknown, erro: ErroFactory) {
  if (!valor || typeof valor !== "object") throw erro(502, "oauth_invalido");
  const j = valor as Record<string, unknown>;
  // RFC 6750 b64token; tokens cannot inject headers. Expiry is optional in OAuth2.
  if (typeof j.access_token !== "string" || j.access_token.length > 16_384 || !/^[A-Za-z0-9._~+/-]+=*$/.test(j.access_token)
    || (j.token_type !== undefined && (typeof j.token_type !== "string" || j.token_type.toLowerCase() !== "bearer"))
    || (j.expires_in !== undefined && (typeof j.expires_in !== "number" || !Number.isFinite(j.expires_in) || j.expires_in <= 0 || j.expires_in > 31_536_000))) throw erro(502, "oauth_invalido");
  return { token: j.access_token, expiresIn: (j.expires_in as number | undefined) ?? 3600 };
}

/** A credential change invalidates both cached tokens and in-flight logins; only hashes are retained. */
export function criarCacheOAuth() {
  let cache: { chave: string; token: string; exp: number } | undefined;
  let pendente: { chave: string; promessa: Promise<{ token: string; expiresIn: number }> } | undefined;
  let versao = 0;
  return async (identidade: string[], forcar: boolean, autenticar: () => Promise<{ token: string; expiresIn: number }>) => {
    const chave = createHash("sha256").update(JSON.stringify(identidade)).digest("hex");
    if (!forcar && cache?.chave === chave && cache.exp - Date.now() > 300_000) return { token: cache.token, expiresIn: Math.floor((cache.exp - Date.now()) / 1000) };
    if (pendente?.chave === chave) return pendente.promessa;
    cache = undefined;
    const atual = ++versao;
    const promessa = (async () => {
      try {
        const token = await autenticar();
        if (atual === versao) cache = { chave, token: token.token, exp: Date.now() + token.expiresIn * 1000 };
        return token;
      } finally { if (atual === versao) pendente = undefined; }
    })();
    pendente = { chave, promessa };
    return promessa;
  };
}
