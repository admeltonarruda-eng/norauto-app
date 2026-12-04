export const POWERFLEET_MONITOR = "powerfleet-monitor";
export const POWERFLEET_INTERVALO_MIN = 30;
export const POWERFLEET_TIMEOUT_MS = 12_000;
export const POWERFLEET_DEADLINE_MS = 20_000;

export function chaveAlertaPowerFleet(etapa: string, dia: string, destinatario: string) {
  const numero = etapa.split(".")[0] ?? "desconhecida";
  return `${POWERFLEET_MONITOR}-${dia}-${encodeURIComponent(numero)}-${encodeURIComponent(destinatario)}`;
}

export function esperaPowerFleet(status?: number) {
  return status === 429 ? 65 * 60_000 : 0;
}