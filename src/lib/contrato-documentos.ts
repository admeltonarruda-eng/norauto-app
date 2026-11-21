import { competenciaToSort } from "./qqp-vigencia";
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

/** Preço esperado da linha QQP na competência: preço do aditivo quando já vigente, senão o original. */
export function precoEsperado(q: { preco_unitario: number; preco_unitario_aditivo: number | null; vigencia_competencia: string | null }, competencia: string): number {
  const v = competenciaToSort(q.vigencia_competencia), c = competenciaToSort(competencia) ?? competencia;
  if (q.preco_unitario_aditivo != null && v && v <= c) return Number(q.preco_unitario_aditivo);
  return Number(q.preco_unitario);
}

/** Itens com quantidade > 0 cujo preço lançado (valor ÷ quantidade) difere do esperado em mais de R$ 0,005. Só avisa. */
export function divergenciasPreco<T extends { quantidade: number; valor: number; esperado: number }>(itens: T[]): (T & { lancado: number })[] {
  return itens.filter((i) => Number(i.quantidade) > 0).map((i) => ({ ...i, lancado: Number(i.valor) / Number(i.quantidade) }))
    .filter((i) => Math.abs(i.lancado - i.esperado) > 0.005);
}
