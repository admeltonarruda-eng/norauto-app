/** Metadados públicos: igualdade de fonte coberta pelo hash, nunca de banco/configuração secreta. */
export const PUBLICACAO_REFERENCIA = "https://norauto-app-alpha.vercel.app";
export type SystemVersion = {
  schemaVersion: 1; appId: "norauto-gestao"; releaseVersion: string;
  sourceHash: string; sourceAlgorithm: "hash-v1"; generatedAt: string;
  commit: string | null; buildId: string; env?: string;
};
export function validarVersao(value: unknown): SystemVersion {
  if (!value || typeof value !== "object") throw new Error("Arquivo de versão inválido.");
  const r = value as Record<string, unknown>;
  if (r.schemaVersion !== 1 || r.appId !== "norauto-gestao" || r.sourceAlgorithm !== "hash-v1"
    || typeof r.sourceHash !== "string" || !/^[a-f0-9]{64}$/.test(r.sourceHash)
    || typeof r.releaseVersion !== "string" || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(r.releaseVersion)
    || typeof r.generatedAt !== "string" || !Number.isFinite(Date.parse(r.generatedAt))
    || typeof r.buildId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.buildId)
    || !(r.commit === null || (typeof r.commit === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(r.commit)))
    || (r.env !== undefined && (typeof r.env !== "string" || !/^[\w-]{1,32}$/.test(r.env)))) {
    throw new Error("Identificação ausente ou incompatível. Gere a versão e publique o manifesto junto com o sistema.");
  }
  return { schemaVersion: 1, appId: "norauto-gestao", releaseVersion: r.releaseVersion,
    sourceHash: r.sourceHash, sourceAlgorithm: "hash-v1", generatedAt: r.generatedAt,
    commit: r.commit as string | null, buildId: r.buildId, ...(r.env ? {env: r.env as string} : {}) };
}
export function compararVersoes(a: unknown, b: unknown): "igual" | "diferente" | "indisponivel" {
  try { return validarVersao(a).sourceHash === validarVersao(b).sourceHash ? "igual" : "diferente"; }
  catch { return "indisponivel"; }
}
/** Só consulta a origem pública fixa confirmada pelo usuário. Sem cookies/token e sem proxy. */
export async function consultarPublicacao(signal?: AbortSignal): Promise<SystemVersion> {
  const r = await fetch(`${PUBLICACAO_REFERENCIA}/version.json?t=${Date.now()}`, {
    cache: "no-store", credentials: "omit", redirect: "error", signal,
    headers: { Accept: "application/json" },
  });
  if (!r.ok) throw new Error("A publicação não forneceu sua versão. Publique o manifesto com o sistema ou carregue o JSON exportado pela tela publicada.");
  if (!r.headers.get("content-type")?.includes("application/json")) throw new Error("O endereço devolveu uma página, não uma identificação de versão.");
  const text = await r.text();
  if (text.length > 10_000) throw new Error("Identificação de versão excede o tamanho permitido.");
  return validarVersao(JSON.parse(text));
}
