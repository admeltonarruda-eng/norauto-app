/** Evolução da importação em lote a partir do histórico por arquivo (`bm_lote_eventos`). Browser-safe. */
export type EventoLoteRow = { created_at: string; lote_id: string; arquivo_sha256: string; acao: string; measurement_id: string | null; divergencias: unknown };
export type PontoLote = { periodo: string; lotes: number; documentos: number; divergencias: number; arquivadas: number; lancadas: number };
export type Agrupamento = "mes" | "semana";

/** Chave do período no fuso de Brasília: "2026-11" ou a segunda-feira da semana "2026-11-16". */
export function periodoDe(iso: string, por: Agrupamento) {
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000);
  if (por === "mes") return d.toISOString().slice(0, 7);
  const dia = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dia * 86400_000).toISOString().slice(0, 10);
}

/**
 * Lotes = envios distintos; documentos = arquivos identificados (uma vez por lote);
 * divergências = apontamentos distintos por lote (o mesmo aviso do grupo conta uma vez) nas conferências;
 * medições arquivadas/lançadas = medições distintas que receberam documento/valor no período.
 */
export function evolucaoLotes(eventos: EventoLoteRow[], por: Agrupamento): PontoLote[] {
  const m = new Map<string, { lotes: Set<string>; docs: Set<string>; divs: Set<string>; arq: Set<string>; lan: Set<string> }>();
  for (const e of eventos) {
    const k = periodoDe(e.created_at, por);
    const p = m.get(k) ?? { lotes: new Set(), docs: new Set(), divs: new Set(), arq: new Set(), lan: new Set() };
    p.lotes.add(e.lote_id);
    if (e.acao === "identificado") p.docs.add(`${e.lote_id}|${e.arquivo_sha256}`);
    if (e.acao === "conferido" && Array.isArray(e.divergencias))
      for (const d of e.divergencias as { severidade?: string; mensagem?: string }[])
        if (d?.severidade !== "info" && d?.mensagem) p.divs.add(`${e.lote_id}|${d.mensagem}`);
    if (e.acao === "arquivado" && e.measurement_id) p.arq.add(e.measurement_id);
    if (e.acao === "lancado" && e.measurement_id) p.lan.add(e.measurement_id);
    m.set(k, p);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodo, p]) => ({
    periodo, lotes: p.lotes.size, documentos: p.docs.size, divergencias: p.divs.size, arquivadas: p.arq.size, lancadas: p.lan.size,
  }));
}
