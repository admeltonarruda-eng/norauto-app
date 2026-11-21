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
