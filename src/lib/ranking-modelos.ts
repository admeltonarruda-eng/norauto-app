import { mediasPorVeiculo } from "@/lib/abastecimento";

type Lanc = { placa: string; veiculo_id: string | null; data: string; litros: number; valor_total: number; km: number | null; combustivel: string | null; posto?: string | null };

const naoComb = (c: string | null) => !!c && /ARLA|ADITIV|LUBRIF|OLEO|ÓLEO/i.test(c);

/** Abastecimentos de uma placa em ordem, com km rodado e km/l de cada um (desde o anterior com km). */
export function linhaDoTempoPlaca<T extends Lanc>(lista: T[]) {
  const ord = [...lista].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
  let kmAnt: number | null = null;
  return ord.map((a) => {
    const comb = !naoComb(a.combustivel);
    let rodado: number | null = null, kml: number | null = null;
    if (comb && a.km != null) {
      if (kmAnt != null && a.km > kmAnt) { rodado = a.km - kmAnt; kml = Number(a.litros) > 0 ? rodado / Number(a.litros) : null; }
      kmAnt = a.km;
    }
    return { ...a, rodado, kml, combustivelReal: comb };
  });
}

export type ModeloRank = { modelo: string; veiculos: number; abastecimentos: number; litros: number; valor: number; km: number; kml: number | null; meses: number; litrosMes: number };

/** Ranking por modelo: km/l = km somado ÷ litros consumidos nesses km; ordem da melhor para a pior média. */
export function rankingPorModelo(lista: Lanc[], modeloDe: (veiculoId: string | null, placa: string) => string): ModeloRank[] {
  const medias = mediasPorVeiculo(lista.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) })) as never);
  const porPlacaModelo = new Map<string, string>();
  for (const a of lista) if (!porPlacaModelo.has(a.placa)) porPlacaModelo.set(a.placa, modeloDe(a.veiculo_id, a.placa));
  const meses = new Map<string, Set<string>>();
  const qtd = new Map<string, number>();
  for (const a of lista) {
    const m = porPlacaModelo.get(a.placa) ?? "Sem modelo";
    if (!meses.has(m)) meses.set(m, new Set());
    meses.get(m)!.add(a.data.slice(0, 7));
    qtd.set(m, (qtd.get(m) ?? 0) + 1);
  }
  const agg = new Map<string, { v: number; litros: number; valor: number; km: number; litrosKm: number }>();
  for (const x of medias) {
    const m = porPlacaModelo.get(x.placa) ?? "Sem modelo";
    const g = agg.get(m) ?? { v: 0, litros: 0, valor: 0, km: 0, litrosKm: 0 };
    g.v++; g.litros += x.litros; g.valor += x.valor;
    if (x.kml && x.km && x.km > 0) { g.km += x.km; g.litrosKm += x.km / x.kml; }
    agg.set(m, g);
  }
  return [...agg].map(([modelo, g]) => {
    const n = meses.get(modelo)?.size ?? 1;
    return { modelo, veiculos: g.v, abastecimentos: qtd.get(modelo) ?? 0, litros: g.litros, valor: g.valor, km: g.km, kml: g.litrosKm > 0 ? g.km / g.litrosKm : null, meses: n, litrosMes: g.litros / n };
  }).sort((a, b) => (b.kml ?? -1) - (a.kml ?? -1) || b.litros - a.litros);
}
