// EPI obrigatório por função (posto/risco): quem está sem o EPI exigido. Browser-safe, só leitura.
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/\s+/g, " ");

export type Exigencia = { funcao: string; item_id: string; ativo: boolean; risco?: string };
export type ColabFuncao = { id: string; funcao: string | null; ativo: boolean };
export type EntregaUso = { colaborador_id: string; item_id: string; devolvido_em: string | null; anulada_em?: string | null; troca_prevista?: string | null };
export type Pendencia = { colaborador_id: string; item_id: string; situacao: "sem_entrega" | "troca_vencida"; risco: string };

/** Função "*" vale para todos. Item em uso = entregue, não devolvido, não anulado; troca vencida também é pendência. */
export function pendenciasObrigatorias(colabs: ColabFuncao[], exig: Exigencia[], entregas: EntregaUso[], hoje: string): Pendencia[] {
  const ativas = exig.filter((e) => e.ativo);
  const uso = new Map<string, EntregaUso[]>();
  for (const e of entregas) if (!e.devolvido_em && !e.anulada_em) { const k = `${e.colaborador_id}|${e.item_id}`; uso.set(k, [...(uso.get(k) ?? []), e]); }
  const out: Pendencia[] = [];
  for (const c of colabs) {
    if (!c.ativo) continue;
    const f = norm(c.funcao);
    const vistos = new Set<string>();
    for (const x of ativas) {
      if (vistos.has(x.item_id) || (x.funcao !== "*" && norm(x.funcao) !== f)) continue;
      vistos.add(x.item_id);
      const lista = uso.get(`${c.id}|${x.item_id}`) ?? [];
      if (!lista.length) out.push({ colaborador_id: c.id, item_id: x.item_id, situacao: "sem_entrega", risco: x.risco ?? "" });
      else if (lista.every((e) => e.troca_prevista && e.troca_prevista < hoje)) out.push({ colaborador_id: c.id, item_id: x.item_id, situacao: "troca_vencida", risco: x.risco ?? "" });
    }
  }
  return out;
}
