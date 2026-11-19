// Chamada única ao Microsoft Graph para ler as abas do SharePoint (somente leitura).
// Toda chamada sai com prazo e tem uma tentativa extra quando o Graph demora ou pede espera:
// sem isso, uma chamada pendurada deixa a execução "rodando", segura o lease e trava a hora seguinte.
const GATEWAY = "https://connector-gateway.lovable.dev/microsoft_sharepoint";
export const PRAZO_LEITURA_MS = 25_000;
const ESPERA_NOVA_TENTATIVA_MS = 1500;

/** Falha que vale a pena tentar de novo: não respondeu, pediu espera ou caiu do lado do SharePoint. */
export class SemResposta extends Error {}

async function uma<T>(path: string, onde: string): Promise<T> {
  const lov = process.env["LOVABLE_API_KEY"];
  const key = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  if (!lov || !key) throw new Error("Conexão com o SharePoint não configurada.");
  let r: Response;
  try {
    r = await fetch(`${GATEWAY}${path}`, { headers: { Authorization: `Bearer ${lov}`, "X-Connection-Api-Key": key }, signal: AbortSignal.timeout(PRAZO_LEITURA_MS) });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new SemResposta(`A leitura da planilha no SharePoint passou de ${PRAZO_LEITURA_MS / 1000} s e foi interrompida.`);
    }
    throw e;
  }
  if (r.status === 429) throw new SemResposta("O SharePoint pediu espera (muitas leituras ao mesmo tempo).");
  if (r.status >= 500) throw new SemResposta(`O SharePoint falhou ao responder (${r.status}).`);
  if (!r.ok) {
    const body = await r.text();
    console.error(`SharePoint [${r.status}]: ${body.slice(0, 500)}`);
    throw new Error(r.status === 401 || r.status === 403
      ? "O SharePoint recusou o acesso à planilha (conexão expirada ou sem permissão)."
      : r.status === 404 ? `Planilha ou aba ${onde} não encontrada no SharePoint.` : `Falha ao ler a planilha no SharePoint (${r.status}).`);
  }
  return (await r.json()) as T;
}

/** Lê do Graph com prazo e uma nova tentativa quando a falha é de demora. Recusa de acesso não é repetida. */
export async function grafar<T>(path: string, onde = "indicada"): Promise<T> {
  try {
    return await uma<T>(path, onde);
  } catch (e) {
    if (!(e instanceof SemResposta)) throw e;
    console.error(`SharePoint: ${e.message} Tentando de novo.`);
    await new Promise((s) => setTimeout(s, ESPERA_NOVA_TENTATIVA_MS));
    return await uma<T>(path, onde);
  }
}

/** Versão do arquivo (data da última alteração + eTag) sem baixar nada: serve para pular a leitura quando a planilha não mudou. */
export async function versaoArquivo(drive: string, item: string): Promise<string> {
  const r = await grafar<{ lastModifiedDateTime?: string; eTag?: string }>(`/drives/${drive}/items/${item}?$select=lastModifiedDateTime,eTag`, "arquivo");
  return `${r.lastModifiedDateTime ?? ""}|${r.eTag ?? ""}`;
}
