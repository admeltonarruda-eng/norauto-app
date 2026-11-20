/**
 * Telemetria do Robô Avaliador (fase 1): só observa. Nunca envia conteúdo — apenas tamanho,
 * rota, perfil e dispositivo. Falha silenciosa e sem await na tela (fila enviada em lote).
 */
import { supabase } from "@/integrations/supabase/client";

export type AcaoRobo = "view" | "create" | "update" | "delete" | "export" | "search" | "submit";
export type ContextoRobo = { rota?: string; payload_size?: number; perfil?: string; dispositivo?: string };
export type EventoRobo = { featureKey: string; acao: AcaoRobo; duracaoMs?: number; sucesso?: boolean; codigoErro?: string; contexto?: ContextoRobo };

const SALT = "norauto-robo-avaliador-v1";
const TTL = 5 * 60_000;
const fila: Record<string, unknown>[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let hashCache: { uid: string; hash: string; em: number } | null = null;
/** Cache de chaves de funcionalidade já aceitas (5 min); a resolução chave → id é feita no banco. */
const chavesRecusadas = new Map<string, number>();

export const sessaoId = (() => {
  try {
    const k = "robo_sessao"; const s = sessionStorage.getItem(k);
    if (s) return s; const n = crypto.randomUUID(); sessionStorage.setItem(k, n); return n;
  } catch { return "sem-sessao"; }
})();

export async function hashUsuario(uid: string): Promise<string> {
  const dados = new TextEncoder().encode(`${uid}:${SALT}`);
  const d = await crypto.subtle.digest("SHA-256", dados);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

let perfilAtual: string | undefined;
let usuarioAtual: string | undefined;
export function definirUsuarioRobo(uid: string | undefined, perfil: string | undefined) { usuarioAtual = uid; perfilAtual = perfil; }

async function enviar() {
  timer = null;
  const lote = fila.splice(0, 200);
  if (!lote.length || !usuarioAtual) return;
  try {
    if (!hashCache || hashCache.uid !== usuarioAtual || Date.now() - hashCache.em > TTL) hashCache = { uid: usuarioAtual, hash: await hashUsuario(usuarioAtual), em: Date.now() };
    for (const e of lote) e["usuario_hash"] = hashCache.hash;
    await supabase.rpc("robo_registrar_eventos", { _eventos: lote as never });
  } catch { /* silencioso: a telemetria nunca quebra a tela */ }
  if (fila.length) agendar();
}
function agendar() { if (!timer) timer = setTimeout(() => void enviar(), 8000); }

export function trackFeatureEvent(ev: EventoRobo): void {
  try {
    if (!ev.featureKey || (chavesRecusadas.get(ev.featureKey) ?? 0) > Date.now()) return;
    fila.push({
      feature_key: ev.featureKey, acao: ev.acao, sessao_id: sessaoId,
      duracao_ms: Math.max(0, Math.round(ev.duracaoMs ?? 0)), sucesso: ev.sucesso ?? true,
      codigo_erro: ev.codigoErro ? String(ev.codigoErro).slice(0, 40) : null,
      contexto: { rota: ev.contexto?.rota ?? ev.featureKey, payload_size: ev.contexto?.payload_size ?? 0, perfil: ev.contexto?.perfil ?? perfilAtual ?? null, dispositivo: ev.contexto?.dispositivo ?? dispositivo() },
    });
    if (fila.length > 500) fila.splice(0, fila.length - 500);
    agendar();
  } catch { /* silencioso */ }
}

export function dispositivo(): string {
  try { return window.innerWidth < 768 ? "celular" : window.innerWidth < 1200 ? "tablet" : "desktop"; } catch { return "desconhecido"; }
}

/** Classifica uma chamada ao backend em ação do robô (null = não observar). */
export function classificarChamada(url: string, metodo: string, prefer = ""): AcaoRobo | null {
  if (/robo_registrar_eventos/.test(url) || /\/auth\/v1\//.test(url)) return null;
  const m = metodo.toUpperCase();
  if (/\/rest\/v1\/rpc\//.test(url)) return "submit";
  if (/\/functions\/v1\/|\/_serverFn\//.test(url)) return "submit";
  if (!/\/rest\/v1\/|\/storage\/v1\//.test(url)) return null;
  if (m === "GET" || m === "HEAD") return /[?&][^=]+=(ilike|like|fts|plfts|wfts)\.|[?&]or=/.test(decodeURIComponent(url)) ? "search" : "view";
  if (m === "DELETE") return "delete";
  if (m === "PATCH" || m === "PUT") return "update";
  if (m === "POST") return /resolution=merge-duplicates/.test(prefer) ? "update" : "create";
  return null;
}
