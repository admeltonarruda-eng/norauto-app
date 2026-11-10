/** Checagens objetivas de abastecimentos selecionados contra o histórico (browser-safe). A IA só complementa. */
export type RegAbast = { id: string; placa: string | null; data: string; litros: number; valor_total: number; km: number | null; posto_id: string | null };
export type Achado = { id: string; tipo: "duplicidade" | "valor" | "litros" | "km" | "preco"; severidade: "alta" | "media"; motivo: string };

const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function checarAbastecimentos(sel: RegAbast[], historico: RegAbast[]): Achado[] {
  const out: Achado[] = [];
  const todos = [...historico, ...sel.filter((s) => !historico.some((h) => h.id === s.id))];
  for (const r of sel) {
    const placa = (r.placa ?? "").toUpperCase();
    const dup = todos.find((o) => o.id !== r.id && (o.placa ?? "").toUpperCase() === placa && o.data === r.data && Math.abs(o.litros - r.litros) < 0.01);
    if (dup) out.push({ id: r.id, tipo: "duplicidade", severidade: "alta", motivo: `Mesma placa, data e litros de outro lançamento (${dup.data}, ${dup.litros} L).` });
    const hist = historico.filter((h) => h.id !== r.id && (h.placa ?? "").toUpperCase() === placa);
    if (hist.length >= 3) {
      const ml = mediana(hist.map((h) => h.litros));
      if (ml > 0 && r.litros > ml * 1.8) out.push({ id: r.id, tipo: "litros", severidade: "media", motivo: `Litros ${r.litros} muito acima da mediana do veículo (${ml.toFixed(1)} L).` });
      const precos = hist.filter((h) => h.litros > 0 && h.valor_total > 0).map((h) => h.valor_total / h.litros);
      if (precos.length >= 3 && r.litros > 0) {
        const mp = mediana(precos), p = r.valor_total / r.litros;
        if (Math.abs(p - mp) / mp > 0.15) out.push({ id: r.id, tipo: "preco", severidade: "media", motivo: `Preço por litro R$ ${p.toFixed(3)} difere >15% da mediana (R$ ${mp.toFixed(3)}).` });
      }
    }
    if (r.km != null) {
      const ant = hist.filter((h) => h.km != null && h.data < r.data).sort((a, b) => (a.data < b.data ? 1 : -1))[0];
      if (ant && ant.km != null && r.km < ant.km) out.push({ id: r.id, tipo: "km", severidade: "alta", motivo: `Km ${r.km} menor que o abastecimento anterior (${ant.km} em ${ant.data}).` });
    }
  }
  return out;
}
