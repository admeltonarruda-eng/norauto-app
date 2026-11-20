/** Métrica: boletins de medição aprovados e entregues ao cliente, por mês de competência.
 * Entregue = medição com status "aprovado" e envio ao cliente com status "enviado". */
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** "DEZ/2026" ou "2026-12" → "2026-12"; formato desconhecido → null. */
export function competenciaIso(c: string | null | undefined): string | null {
  if (!c) return null;
  const s = c.trim().toUpperCase();
  const iso = /^(\d{4})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const m = /^([A-Z]{3})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const i = MESES.indexOf(m[1]!);
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, "0")}`;
}

export interface MedicaoBm { id: string; contract_id: string; competencia: string; status: string }
export interface EnvioBm { measurement_id: string | null; status: string; enviado_em: string | null }
export interface LinhaMes { mes: string; aprovados: number; entregues: number; pendentes: number }

export function bmsEntreguesPorMes(
  medicoes: MedicaoBm[], envios: EnvioBm[],
  filtro: { contrato?: string; de?: string; ate?: string } = {},
): LinhaMes[] {
  const enviados = new Set(envios.filter((e) => e.status === "enviado" && e.measurement_id).map((e) => e.measurement_id!));
  const porMes = new Map<string, LinhaMes>();
  for (const m of medicoes) {
    if (m.status !== "aprovado") continue;
    if (filtro.contrato && m.contract_id !== filtro.contrato) continue;
    const mes = competenciaIso(m.competencia);
    if (!mes) continue;
    if (filtro.de && mes < filtro.de) continue;
    if (filtro.ate && mes > filtro.ate) continue;
    const l = porMes.get(mes) ?? { mes, aprovados: 0, entregues: 0, pendentes: 0 };
    l.aprovados++;
    if (enviados.has(m.id)) l.entregues++; else l.pendentes++;
    porMes.set(mes, l);
  }
  return [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}
