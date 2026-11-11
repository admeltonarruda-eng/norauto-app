/** Maior km por veículo, para gravar uma vez só por veículo numa importação. */
export function kmMaximoPorVeiculo(linhas: { veiculo_id: string | null | undefined; km: number | null | undefined }[]) {
  const m = new Map<string, number>();
  for (const l of linhas) {
    if (!l.veiculo_id || l.km == null || !Number.isFinite(l.km)) continue;
    m.set(l.veiculo_id, Math.max(m.get(l.veiculo_id) ?? 0, l.km));
  }
  return m;
}
