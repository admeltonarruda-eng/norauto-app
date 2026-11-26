import { obterToken } from "./powerfleet-api.server";
import { lerJsonPowerFleet } from "./telemetria-api-dados";

/** Only documented read endpoints. IDs stay strings and provider bodies never enter error messages. */
export async function lerPowerFleet(path: string, entityIds?: string[]) {
  const { token, regiao } = await obterToken();
  const response = await fetch(`https://integrate.${regiao}.mixtelematics.com${path}`, {
    method: entityIds ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
    ...(entityIds ? { body: `{"EntityIds":[${entityIds.join(",")}]}` } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Power Fleet: HTTP ${response.status}${response.status === 429 ? ". Aguarde pelo menos uma hora antes de tentar novamente." : ". A consulta não foi concluída."}`);
  const text = await response.text();
  const value = text ? lerJsonPowerFleet(text) : [];
  if (!Array.isArray(value)) throw new Error("Power Fleet retornou um formato não reconhecido.");
  return value as Record<string, unknown>[];
}