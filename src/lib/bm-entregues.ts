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

export interface AprovacaoHist { measurement_id: string; to_status: string; changed_at: string }
export interface LinhaBm { id: string; contract_id: string; mes: string; aprovado_em: string | null; enviado_em: string | null; dias: number | null }

/** Registro de cada BM aprovado: data de aprovação (última passagem para "aprovado" no histórico; sem histórico,
 *  a data de aprovação do gestor; sem nenhuma, null — nunca inventada) e data do primeiro envio confirmado ao cliente. */
export function bmsEntreguesDetalhe(
  medicoes: (MedicaoBm & { aprovado_gestor_em?: string | null })[], historico: AprovacaoHist[], envios: EnvioBm[],
  filtro: { contrato?: string; de?: string; ate?: string } = {},
): LinhaBm[] {
  const aprov = new Map<string, string>();
  for (const h of historico) if (h.to_status === "aprovado" && (!aprov.has(h.measurement_id) || h.changed_at > aprov.get(h.measurement_id)!)) aprov.set(h.measurement_id, h.changed_at);
  const env = new Map<string, string>();
  for (const e of envios) if (e.status === "enviado" && e.measurement_id && e.enviado_em && (!env.has(e.measurement_id) || e.enviado_em < env.get(e.measurement_id)!)) env.set(e.measurement_id, e.enviado_em);
  const out: LinhaBm[] = [];
  for (const m of medicoes) {
    if (m.status !== "aprovado") continue;
    if (filtro.contrato && m.contract_id !== filtro.contrato) continue;
    const mes = competenciaIso(m.competencia);
    if (!mes || (filtro.de && mes < filtro.de) || (filtro.ate && mes > filtro.ate)) continue;
    const aprovado_em = aprov.get(m.id) ?? m.aprovado_gestor_em ?? null;
    const enviado_em = env.get(m.id) ?? null;
    const dias = aprovado_em && enviado_em ? Math.max(0, Math.round((new Date(enviado_em).getTime() - new Date(aprovado_em).getTime()) / 864e5)) : null;
    out.push({ id: m.id, contract_id: m.contract_id, mes, aprovado_em, enviado_em, dias });
  }
  return out.sort((a, b) => b.mes.localeCompare(a.mes));
}

/** Média de dias entre aprovação e envio por mês (só BMs com as duas datas); mês sem base = null. */
export function mediaDiasPorMes(linhas: LinhaBm[]): Map<string, number | null> {
  const acc = new Map<string, number[]>();
  for (const l of linhas) { const a = acc.get(l.mes) ?? []; if (l.dias != null) a.push(l.dias); acc.set(l.mes, a); }
  return new Map([...acc].map(([m, a]) => [m, a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null]));
}
