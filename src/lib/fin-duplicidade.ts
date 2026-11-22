// Duplicidade de lançamentos financeiros (browser-safe). Os lançamentos espelham a planilha do fluxo de caixa (fonte da verdade,
// nunca editada), onde dois pagamentos iguais no mesmo dia podem ser reais — por isso NADA é excluído sozinho: toda exclusão
// exige confirmação de uma pessoa, que só tira o repetido dos totais (registro em fin_lancamento_duplicidades, com desfazer).
export type LancFin = { id: string; empresa: string; data: string; tipo: string; valor: number; descricao: string | null; finalidade: string | null; linha: number | null };
export type GrupoDuplicado = { manter: LancFin; repetidos: LancFin[]; certeza: "provavel" | "possivel"; motivo: string };

const norm = (s: string | null) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();

/** Agrupa por empresa + data + tipo + valor + descrição normalizada. "provavel" = linhas vizinhas na planilha (até 2 de distância)
 *  e mesma finalidade, típico de linha copiada; "possivel" = resto (pode ser pagamento repetido de verdade). Fica a primeira linha. */
export function encontrarDuplicadosFin(lancs: LancFin[], decididos: Set<string> = new Set()): GrupoDuplicado[] {
  const g = new Map<string, LancFin[]>();
  for (const l of lancs) {
    if (decididos.has(l.id)) continue;
    const k = [l.empresa, l.data, l.tipo, Number(l.valor).toFixed(2), norm(l.descricao)].join("|");
    (g.get(k) ?? g.set(k, []).get(k)!).push(l);
  }
  const out: GrupoDuplicado[] = [];
  for (const itens of g.values()) {
    if (itens.length < 2) continue;
    const ord = [...itens].sort((a, b) => (a.linha ?? 1e9) - (b.linha ?? 1e9) || a.id.localeCompare(b.id));
    const [manter, ...repetidos] = ord as [LancFin, ...LancFin[]];
    const vizinhas = ord.every((l, i) => i === 0 || (l.linha != null && ord[i - 1]!.linha != null && l.linha - ord[i - 1]!.linha! <= 2));
    const mesmaFin = ord.every((l) => norm(l.finalidade) === norm(manter.finalidade));
    const certeza = vizinhas && mesmaFin ? "provavel" : "possivel";
    out.push({ manter, repetidos, certeza, motivo: `${ord.length} lançamentos iguais (${manter.empresa}, ${manter.data}, ${manter.tipo}, R$ ${Number(manter.valor).toFixed(2)})${certeza === "provavel" ? " em linhas vizinhas da planilha" : ""}.` });
  }
  return out.sort((a, b) => (a.certeza === b.certeza ? b.manter.data.localeCompare(a.manter.data) : a.certeza === "provavel" ? -1 : 1));
}

/** Tira dos totais os lançamentos confirmados como repetidos. */
export const semDuplicadosFin = <T extends { id: string }>(lancs: T[], excluidos: Set<string>) => (excluidos.size ? lancs.filter((l) => !excluidos.has(l.id)) : lancs);
