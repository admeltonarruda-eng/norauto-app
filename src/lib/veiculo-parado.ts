// Veículo parado: ativo, sem contrato vigente e sem O.S. aberta há mais de N dias (padrão 3).
// "Parado desde" = o mais recente entre fim da locação, última O.S. concluída, última atualização de km e entrada na frota.
export const DIAS_PARADO = 3;

export type VeiculoParadoIn = {
  id: string; placa: string; modelo?: string | null; ativo: boolean | null; contract_id: string | null;
  locacao_termino?: string | null; km_atual_atualizado_em?: string | null; data_entrada?: string | null; created_at?: string | null;
};
export type OsParadoIn = { veiculo_id: string | null; status: string | null; concluida_em?: string | null };
export type VeiculoParado = { id: string; placa: string; modelo: string | null; desde: number | null; dias: number | null };

const FECHADAS = new Set(["concluida", "cancelada", "fechada", "finalizada"]);
const ms = (s?: string | null) => { if (!s) return null; const t = Date.parse(s); return Number.isNaN(t) ? null : t; };

export function veiculosParados(vs: VeiculoParadoIn[], os: OsParadoIn[], agora: number, dias = DIAS_PARADO): VeiculoParado[] {
  const aberta = new Set<string>(); const ultimaOs = new Map<string, number>();
  for (const o of os) {
    if (!o.veiculo_id) continue;
    if (!FECHADAS.has(String(o.status ?? "").toLowerCase())) aberta.add(o.veiculo_id);
    const c = ms(o.concluida_em); if (c != null && c > (ultimaOs.get(o.veiculo_id) ?? 0)) ultimaOs.set(o.veiculo_id, c);
  }
  const out: VeiculoParado[] = [];
  for (const v of vs) {
    if (!v.ativo || v.contract_id || aberta.has(v.id)) continue;
    const loc = ms(v.locacao_termino);
    if (loc != null && loc >= agora) continue; // locação ainda vigente
    const marcos = [loc, ultimaOs.get(v.id) ?? null, ms(v.km_atual_atualizado_em), ms(v.data_entrada) ?? ms(v.created_at)].filter((x): x is number => x != null);
    const desde = marcos.length ? Math.max(...marcos) : null;
    const d = desde == null ? null : Math.floor((agora - desde) / 86_400_000);
    if (d != null && d <= dias) continue;
    out.push({ id: v.id, placa: v.placa, modelo: v.modelo ?? null, desde, dias: d });
  }
  return out.sort((a, b) => (b.dias ?? Infinity) - (a.dias ?? Infinity));
}
