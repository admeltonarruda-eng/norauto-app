import { erroPowerFleet, requisitarPowerFleet } from "./powerfleet-api.server";
import { lerJsonPowerFleet } from "./telemetria-api-dados";

/** Only documented read endpoints. IDs stay strings and provider bodies never enter error messages. */
export async function lerPowerFleet(path: string, entityIds?: string[]) {
  const eventos = /^\/api\/events\/assets\/from\/\d{14}\/to\/\d{14}$/.test(path);
  const consulta = path === "/api/organisationgroups" || /^\/api\/(libraryevents\/organisation|assets\/group|drivers\/group)\/-?\d{1,30}$/.test(path);
  if ((!consulta && !eventos) || (eventos !== (entityIds !== undefined))
    || (entityIds !== undefined && (!Array.isArray(entityIds) || !entityIds.length || !entityIds.every((id) => typeof id === "string" && /^-?\d{1,30}$/.test(id))))) throw erroPowerFleet(400, "entrada_invalida");
  const res = await requisitarPowerFleet(entityIds ? "POST" : "GET", path, entityIds ? `{"EntityIds":[${entityIds.join(",")}]}` : undefined);
  let value: unknown;
  try { value = lerJsonPowerFleet(res.texto); } catch { throw erroPowerFleet(502, "resposta_invalida"); }
  if (!Array.isArray(value) || !value.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))) throw erroPowerFleet(502, "resposta_invalida");
  return value as Record<string, unknown>[];
}
