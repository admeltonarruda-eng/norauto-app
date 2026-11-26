import { z } from "zod";
import { parse } from "lossless-json";
import { normPlaca } from "./placa";

// MiX uses int64 IDs; parsing them as JS numbers silently corrupts identities.
export const lerJsonPowerFleet = (text: string): unknown => parse(text, undefined, (n) => n);
const id = z.string().regex(/^-?\d+$/).max(30);
export const eventoPowerFleet = z.object({
  EventId: id, EventTypeId: id, AssetId: id, DriverId: id,
  StartDateTime: z.string().datetime({ offset: true }),
  Value: z.union([z.string(), z.number()]).nullish(), ValueUnits: z.string().nullish(),
  TotalTimeSeconds: z.coerce.number().nonnegative().nullish(),
  StartPosition: z.object({ Latitude: z.coerce.number(), Longitude: z.coerce.number() }).passthrough().nullish(),
}).passthrough();
export type EventoPowerFleet = z.infer<typeof eventoPowerFleet>;
export function vinculoVeiculo(placa: string, veiculos: { id: string; placa: string; filial_id: string | null }[]) {
  const candidatos = veiculos.filter((v) => normPlaca(v.placa) === normPlaca(placa));
  return candidatos.length === 1 && candidatos[0]?.filial_id ? candidatos[0] : null;
}
export const chaveEventoPowerFleet = (eventoId: string) => `powerfleet:${eventoId}`;
export function podeImportarEvento(externoId: string, existentes: Set<string>) { return !existentes.has(externoId); }