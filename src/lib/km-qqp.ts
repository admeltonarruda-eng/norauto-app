/** Cobrança de km rodado em linhas QQP (browser-safe).
 *  Km do mês por placa = maior leitura do período − maior leitura antes dele (abastecimento, O.S. ou relatório).
 *  Franquia do contrato = franquia por veículo × nº de veículos (frota somada: sobras compensam excessos).
 *  Mensal: cobra o excedente do mês. Global: compara acumulado × franquia acumulada e cobra só o excedente novo. */
export type LeituraKm = { placa: string; data: string; km: number; fonte: string };
export type KmPlaca = { placa: string; km: number | null; de: number | null; ate: number | null; fonte: string | null; porFonte?: Record<string, number> };

export function kmPorPlaca(placas: string[], leituras: LeituraKm[], inicio: string, fim: string): KmPlaca[] {
  return placas.map((placa) => {
    const lp = leituras.filter((l) => l.placa === placa && l.km > 0 && l.data <= fim);
    const no = lp.filter((l) => l.data >= inicio);
    if (!no.length) return { placa, km: null, de: null, ate: null, fonte: null };
    const topo = no.reduce((a, b) => (b.km > a.km ? b : a));
    const porFonte: Record<string, number> = {};
    for (const l of no) porFonte[l.fonte] = Math.max(porFonte[l.fonte] ?? 0, l.km);
    const antes = lp.filter((l) => l.data < inicio).map((l) => l.km);
    const de = antes.length ? Math.max(...antes) : Math.min(...no.map((l) => l.km));
    return { placa, km: Math.max(0, topo.km - de), de, ate: topo.km, fonte: topo.fonte, porFonte };
  });
}

export const mesesEntre = (inicio: string, fim: string) =>
  Math.max(1, (+fim.slice(0, 4) - +inicio.slice(0, 4)) * 12 + (+fim.slice(5, 7) - +inicio.slice(5, 7)) + 1);

export type ApuracaoKm = { quantidade: number; kmRodado: number; franquia: number; semLeitura: string[]; detalhe: string };

export function apurarKm(a: { modo: "mensal" | "global"; franquiaVeiculo: number; placas: KmPlaca[]; meses: number; jaCobrado: number }): ApuracaoKm {
  const semLeitura = a.placas.filter((p) => p.km == null).map((p) => p.placa);
  const kmRodado = a.placas.reduce((s, p) => s + (p.km ?? 0), 0);
  const franquia = a.franquiaVeiculo * a.placas.length * (a.modo === "global" ? a.meses : 1);
  const exc = Math.max(0, kmRodado - franquia);
  const quantidade = a.modo === "global" ? Math.max(0, exc - a.jaCobrado) : exc;
  const fmt = (n: number) => n.toLocaleString("pt-BR");
  const detalhe = [
    `Km ${a.modo === "global" ? `acumulado (${a.meses} meses)` : "do mês"}: ${fmt(kmRodado)} · franquia ${fmt(franquia)} (${fmt(a.franquiaVeiculo)} × ${a.placas.length} veículo(s)${a.modo === "global" ? ` × ${a.meses}` : ""})`,
    a.modo === "global" ? `excedente acumulado ${fmt(exc)} − já cobrado ${fmt(a.jaCobrado)} = ${fmt(quantidade)}` : `excedente ${fmt(quantidade)}`,
    a.placas.filter((p) => p.km != null).map((p) => `${p.placa} ${fmt(p.km!)} km (${p.fonte})`).join("; "),
    semLeitura.length ? `CONFERIR: sem leitura de km — ${semLeitura.join(", ")}` : "",
  ].filter(Boolean).join(" | ");
  return { quantidade, kmRodado, franquia, semLeitura, detalhe };
}
