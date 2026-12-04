import { autenticarPowerFleet, erroPowerFleet, PowerFleetErro, regiao } from "./powerfleet-api.server";
import { requisitarSeguro, textoSeguro, jsonSeguro, type CodigoApi } from "./frota-api-http.server";
export type EtapaDiag = { etapa: string; ok: boolean; detalhe: string; status?: number; codigo?: CodigoApi };

/** Shared read-only diagnostic. Never returns credentials, tokens or raw provider bodies. */
export async function executarDiagnosticoPowerFleet(
  credenciais: Record<string, string | undefined> = process.env,
  requisitar: typeof fetch = fetch,
  timeoutMs = 15_000,
): Promise<{ etapas: EtapaDiag[] }> {
  const etapas: EtapaDiag[] = [];
  const fim = () => ({ etapas });
  const falhar = (etapa: string, e: unknown) => {
    const erro = e instanceof PowerFleetErro ? e : erroPowerFleet(500, "resposta_invalida");
    etapas.push({ etapa, ok: false, detalhe: erro.message, status: erro.status, codigo: erro.codigo });
    return fim();
  };
  const nomes = { POWERFLEET_CLIENT_ID: "Client ID", POWERFLEET_CLIENT_SECRET: "Client Secret", POWERFLEET_USUARIO: "Usuário", POWERFLEET_SENHA: "Senha", POWERFLEET_REGIAO: "Região" };
  const faltam = Object.entries(nomes).filter(([k]) => !(credenciais[k] ?? "").trim()).map(([, nome]) => nome);
  etapas.push({ etapa: "1. Credenciais cadastradas", ok: !faltam.length, detalhe: faltam.length ? `Faltando: ${faltam.join(", ")}.` : "Todas as 5 credenciais estão cadastradas (espaços externos removidos)." });
  if (faltam.length) return fim();
  let r: string;
  try { r = regiao(credenciais); } catch (e) { return falhar("2. Região", e); }
  etapas.push({ etapa: "2. Região", ok: true, detalhe: `Região "${r.toUpperCase()}".` });
  try {
    const res = await requisitarSeguro(`https://identity.${r}.mixtelematics.com/core/.well-known/openid-configuration`, {}, erroPowerFleet, requisitar, Math.min(10_000, timeoutMs));
    if (!res.ok) throw erroPowerFleet(res.status, "http");
    etapas.push({ etapa: "3. Servidor de login da Power Fleet", ok: true, detalhe: "Respondeu normalmente.", status: res.status });
  } catch (e) { return falhar("3. Servidor de login da Power Fleet", e); }
  let token: string;
  try {
    token = (await autenticarPowerFleet(credenciais, requisitar, timeoutMs)).token;
    etapas.push({ etapa: "4. Client ID e Client Secret", ok: true, detalhe: "Aceitos pela Power Fleet." });
    etapas.push({ etapa: "5. Usuário e senha", ok: true, detalhe: "Login aceito e token válido recebido." });
  } catch (e) {
    // invalid_grant/scope identify the user/scope problem, but do not prove client credentials accepted.
    if (e instanceof PowerFleetErro && (e.codigo === "invalid_grant" || e.codigo === "invalid_scope")) return falhar("5. Usuário e senha", e);
    return falhar("4. Client ID e Client Secret", e);
  }
  try {
    const res = await requisitarSeguro(`https://integrate.${r}.mixtelematics.com/api/organisationgroups`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, erroPowerFleet, requisitar, timeoutMs);
    if (!res.ok) throw erroPowerFleet(res.status, "http");
    const json = jsonSeguro(await textoSeguro(res, erroPowerFleet), erroPowerFleet);
    if (!Array.isArray(json) || !json.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))) throw erroPowerFleet(502, "resposta_invalida");
    etapas.push({ etapa: "6. Acesso aos dados da frota", ok: true, detalhe: `Conectado. ${json.length} organização(ões) visíveis para este usuário.`, status: res.status });
  } catch (e) { return falhar("6. Acesso aos dados da frota", e); }
  return fim();
}
