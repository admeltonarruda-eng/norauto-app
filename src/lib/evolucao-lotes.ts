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

export type DivergenciaLote = { lote_id: string; inicio: string; divergencias: { mensagem: string; severidade: string; arquivos: { nome: string; sha: string }[] }[] };

/** Lotes do período que tiveram divergências, com cada aviso (uma vez por lote) e os arquivos que o geraram. */
export function divergenciasDoPeriodo(eventos: (EventoLoteRow & { arquivo_nome: string })[], periodo: string, por: Agrupamento): DivergenciaLote[] {
  const lotes = new Map<string, { inicio: string; m: Map<string, { severidade: string; arquivos: Map<string, string> }> }>();
  for (const e of eventos) {
    if (e.acao !== "conferido" || !Array.isArray(e.divergencias) || periodoDe(e.created_at, por) !== periodo) continue;
    for (const d of e.divergencias as { severidade?: string; mensagem?: string }[]) {
      if (!d?.mensagem || d.severidade === "info") continue;
      const l = lotes.get(e.lote_id) ?? { inicio: e.created_at, m: new Map() };
      if (e.created_at < l.inicio) l.inicio = e.created_at;
      const x = l.m.get(d.mensagem) ?? { severidade: d.severidade ?? "alerta", arquivos: new Map<string, string>() };
      x.arquivos.set(e.arquivo_sha256, e.arquivo_nome);
      l.m.set(d.mensagem, x); lotes.set(e.lote_id, l);
    }
  }
  return [...lotes.entries()].sort(([, a], [, b]) => b.inicio.localeCompare(a.inicio)).map(([lote_id, l]) => ({
    lote_id, inicio: l.inicio,
    divergencias: [...l.m.entries()].sort(([, a], [, b]) => (a.severidade === "critica" ? 0 : 1) - (b.severidade === "critica" ? 0 : 1))
      .map(([mensagem, x]) => ({ mensagem, severidade: x.severidade, arquivos: [...x.arquivos].map(([sha, nome]) => ({ nome, sha })).sort((a, b) => a.nome.localeCompare(b.nome)) })),
  }));
}
