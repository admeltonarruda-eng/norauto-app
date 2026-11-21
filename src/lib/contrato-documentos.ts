/** Revisão/aprovação das versões de documentos do contrato (browser-safe). A decisão mais recente vale. */
export type Decisao = { documento_id: string; status: "em_revisao" | "aprovado" | "reprovado"; vigencia_inicio: string | null; decidido_em: string; observacao?: string | null; responsavel_id?: string };
export type DocBase = { id: string; tipo: string; aditivo_numero: number | null; versao: number; titulo: string };
export const STATUS_DOC: Record<string, string> = { pendente: "Pendente de revisão", em_revisao: "Em revisão", aprovado: "Aprovado", reprovado: "Reprovado" };

export function decisaoAtual(decisoes: Decisao[], docId: string): Decisao | null {
  return decisoes.filter((d) => d.documento_id === docId).sort((a, b) => b.decidido_em.localeCompare(a.decidido_em))[0] ?? null;
}

/** Documento de preço (QQP, aditivo ou contrato) aprovado e vigente na data: maior início de vigência ≤ data. */
export function basePrecoNaData<T extends DocBase>(docs: T[], decisoes: Decisao[], dataIso: string): (T & { vigencia_inicio: string }) | null {
  let melhor: (T & { vigencia_inicio: string }) | null = null;
  for (const d of docs) {
    if (!["qqp", "aditivo", "contrato"].includes(d.tipo)) continue;
    const dec = decisaoAtual(decisoes, d.id);
    if (dec?.status !== "aprovado" || !dec.vigencia_inicio || dec.vigencia_inicio > dataIso) continue;
    if (!melhor || dec.vigencia_inicio > melhor.vigencia_inicio) melhor = { ...d, vigencia_inicio: dec.vigencia_inicio };
  }
  return melhor;
}
