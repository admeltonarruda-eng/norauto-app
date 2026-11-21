// Consumo por veículo (browser-safe): km das O.S. × km/litros dos abastecimentos no período, com variações fora do padrão.
import { mediasPorVeiculo, type Abast } from "./abastecimento";

export const TOLERANCIA_KM_FONTES = 0.1; // diferença aceita entre km das O.S. e km dos abastecimentos
export const TOLERANCIA_KML_MODELO = 0.15; // km/l pior que a média do modelo (mesma regra de consumoForaDaMedia)

export type OsKm = { veiculo_id: string; km_abertura: number | null; km_fechamento: number | null };
export type LinhaConsumo = {
  veiculo_id: string; placa: string; modelo: string; litros: number; valor: number;
  kmAbast: number | null; kmOs: number | null; qtdOs: number; kml: number | null; mediaModelo: number | null;
  difKmPct: number | null; alertas: string[];
};

/** km nas O.S. = maior km registrado − menor km registrado nas O.S. do período (precisa de 2 leituras). */
function kmDasOs(os: OsKm[]): number | null {
  const kms = os.flatMap((o) => [o.km_abertura, o.km_fechamento]).filter((k): k is number => k != null && k > 0);
  return kms.length >= 2 ? Math.max(...kms) - Math.min(...kms) : null;
}

export function relatorioConsumo(abast: Abast[], os: OsKm[], veiculos: Map<string, { placa: string; modelo: string }>): LinhaConsumo[] {
  const medias = mediasPorVeiculo(abast.filter((a) => a.veiculo_id));
  const porModelo = new Map<string, number[]>();
  const base = medias.map((m) => ({ m, v: veiculos.get(m.veiculo_id ?? "") }));
  for (const { m, v } of base) if (m.kml && v) porModelo.set(v.modelo, [...(porModelo.get(v.modelo) ?? []), m.kml]);
  return base.filter((x) => x.v).map(({ m, v }) => {
    const doVeic = os.filter((o) => o.veiculo_id === m.veiculo_id);
    const kmOs = kmDasOs(doVeic);
    const l = porModelo.get(v!.modelo) ?? [];
    const mediaModelo = l.length >= 2 ? l.reduce((s, x) => s + x, 0) / l.length : null;
    const difKmPct = kmOs != null && m.km != null && m.km > 0 ? (kmOs - m.km) / m.km : null;
    const alertas: string[] = [];
    if (m.kml != null && mediaModelo != null && m.kml < mediaModelo * (1 - TOLERANCIA_KML_MODELO)) alertas.push("Consumo pior que a média do modelo");
    if (difKmPct != null && Math.abs(difKmPct) > TOLERANCIA_KM_FONTES) alertas.push("Km das O.S. diferente do km dos abastecimentos");
    if (m.litros > 0 && m.km == null) alertas.push("Abastecimentos sem km suficiente");
    return { veiculo_id: m.veiculo_id!, placa: v!.placa, modelo: v!.modelo, litros: m.litros, valor: m.valor, kmAbast: m.km, kmOs, qtdOs: doVeic.length, kml: m.kml, mediaModelo, difKmPct, alertas };
  }).sort((a, b) => b.alertas.length - a.alertas.length || a.placa.localeCompare(b.placa));
}

// ---- Detalhe das variações: quais abastecimentos e O.S. explicam o alerta ----
export type AbastDet = { data: string; km: number | null; litros: number; valor: number; kmTrecho: number | null; kml: number | null; motivo: string | null };
export type OsDet = { numero: number | null; tipo: string | null; aberta_em: string | null; km_abertura: number | null; km_fechamento: number | null; rodado: number | null; motivo: string | null };
export type OsKmDet = OsKm & { numero?: number | null; tipo?: string | null; aberta_em?: string | null };

/** Lista cada abastecimento (km/l do trecho desde o anterior) e cada O.S. com o motivo de estar fora do padrão. */
export function detalharVariacao(abast: Abast[], os: OsKmDet[], mediaModelo: number | null): { abastecimentos: AbastDet[]; os: OsDet[] } {
  const ord = [...abast].sort((a, b) => String(a.data).localeCompare(String(b.data)) || (Number(a.km) || 0) - (Number(b.km) || 0));
  let ant: number | null = null;
  const abastecimentos = ord.map((a) => {
    const km = a.km != null && Number(a.km) > 0 ? Number(a.km) : null;
    const litros = Number(a.litros) || 0;
    const kmTrecho = km != null && ant != null ? km - ant : null;
    const kml = kmTrecho != null && kmTrecho > 0 && litros > 0 ? kmTrecho / litros : null;
    let motivo: string | null = null;
    if (km == null) motivo = "Sem km registrado";
    else if (kmTrecho != null && kmTrecho <= 0) motivo = "Km menor ou igual ao abastecimento anterior";
    else if (kml != null && mediaModelo != null && kml < mediaModelo * (1 - TOLERANCIA_KML_MODELO)) motivo = "Km/l do trecho abaixo da média do modelo";
    if (km != null && (ant == null || km > ant)) ant = km;
    return { data: String(a.data), km, litros, valor: Number(a.valor_total) || 0, kmTrecho, kml, motivo };
  });
  const kmsAb = abastecimentos.map((a) => a.km).filter((k): k is number => k != null);
  const min = kmsAb.length ? Math.min(...kmsAb) : null, max = kmsAb.length ? Math.max(...kmsAb) : null;
  const osDet = os.map((o) => {
    const ab = o.km_abertura != null && o.km_abertura > 0 ? o.km_abertura : null;
    const fe = o.km_fechamento != null && o.km_fechamento > 0 ? o.km_fechamento : null;
    let motivo: string | null = null;
    if (ab == null && fe == null) motivo = "O.S. sem km registrado";
    else if (ab != null && fe != null && fe < ab) motivo = "Km de fechamento menor que o de abertura";
    else if (min != null && max != null && [ab, fe].some((k) => k != null && (k < min * (1 - TOLERANCIA_KM_FONTES) || k > max * (1 + TOLERANCIA_KM_FONTES)))) motivo = "Km fora da faixa dos abastecimentos";
    return { numero: o.numero ?? null, tipo: o.tipo ?? null, aberta_em: o.aberta_em ?? null, km_abertura: ab, km_fechamento: fe, rodado: ab != null && fe != null ? fe - ab : null, motivo };
  });
  return { abastecimentos, os: osDet };
}
