// Km por O.S. (browser-safe): km de abertura, fechamento e distância rodada, agrupado por veículo.
export type TipoKm = "preventiva" | "corretiva" | "lavagem" | "sinistro";
export const ROTULO_TIPO_KM: Record<TipoKm, string> = { preventiva: "Preventiva", corretiva: "Corretiva", lavagem: "Lavagem", sinistro: "Sinistro" };
export type OsKmIn = { id: string; numero: number; tipo: string; planos: string[] | null; sinistro: boolean | null; status: string; aberta_em: string; concluida_em: string | null; km_abertura: number | null; km_fechamento: number | null; veiculo_id: string; placa: string | null; modelo: string | null };
export type LinhaKm = OsKmIn & { tipoKm: TipoKm; rodado: number | null; aviso: string | null };
export type VeiculoKm = { veiculo_id: string; placa: string; modelo: string | null; ordens: LinhaKm[]; totalRodado: number; semKm: number };

export function tipoKm(o: Pick<OsKmIn, "tipo" | "planos" | "sinistro">): TipoKm {
  if (o.tipo === "corretiva") return o.sinistro ? "sinistro" : "corretiva";
  const p = o.planos ?? [];
  return p.length > 0 && p.every((x) => x === "LAV") ? "lavagem" : "preventiva";
}

/** Distância = fechamento − abertura; sem um dos km fica vazia (nunca zero inventado). */
export function linhaKm(o: OsKmIn): LinhaKm {
  const a = o.km_abertura, f = o.km_fechamento;
  let rodado: number | null = null, aviso: string | null = null;
  if (a == null) aviso = "Sem km de abertura";
  else if (f == null) aviso = o.status === "concluida" ? "Sem km de fechamento" : "O.S. em aberto";
  else if (f < a) aviso = "Fechamento menor que abertura";
  else rodado = f - a;
  return { ...o, tipoKm: tipoKm(o), rodado, aviso };
}

/** Filtra por período (data de abertura, AAAA-MM-DD inclusive) e tipos; agrupa por placa. */
export function relatorioKm(os: OsKmIn[], f: { de?: string; ate?: string; tipos?: TipoKm[] }): VeiculoKm[] {
  const m = new Map<string, VeiculoKm>();
  for (const o of os) {
    const d = o.aberta_em.slice(0, 10);
    if (f.de && d < f.de) continue;
    if (f.ate && d > f.ate) continue;
    const l = linhaKm(o);
    if (f.tipos?.length && !f.tipos.includes(l.tipoKm)) continue;
    const v = m.get(o.veiculo_id) ?? { veiculo_id: o.veiculo_id, placa: o.placa ?? "—", modelo: o.modelo, ordens: [], totalRodado: 0, semKm: 0 };
    v.ordens.push(l);
    if (l.rodado != null) v.totalRodado += l.rodado; else v.semKm++;
    m.set(o.veiculo_id, v);
  }
  for (const v of m.values()) v.ordens.sort((a, b) => a.aberta_em.localeCompare(b.aberta_em) || a.numero - b.numero);
  return [...m.values()].sort((a, b) => a.placa.localeCompare(b.placa));
}
