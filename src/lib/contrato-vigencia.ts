/** Situação de vigência pela data de término (browser-safe). */
export const DIAS_ALERTA_VENCIMENTO = 60;
export type Vigencia = "vencido" | "proximo" | "vigente";

export function vigenciaContrato(
  c: { data_vencimento?: string | null; prazo_indeterminado?: boolean | null },
  hoje: Date = new Date(),
): Vigencia {
  if (c.prazo_indeterminado || !c.data_vencimento) return "vigente";
  const fim = new Date(`${c.data_vencimento}T00:00:00`).getTime();
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  const dias = Math.round((fim - h) / 86400000);
  if (dias < 0) return "vencido";
  if (dias <= DIAS_ALERTA_VENCIMENTO) return "proximo";
  return "vigente";
}
