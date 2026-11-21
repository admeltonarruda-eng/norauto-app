/**
 * BMMs passados (meses já faturados) como base da geração automática. Browser-safe e testável.
 * - Liga cada linha do BMM a uma linha do QQP vigente pelo preço unitário (desempate pela descrição); nunca cria linha.
 * - Só fica pronto quando todas as linhas se ligam, a soma bate com o total e o período já terminou.
 * - A aprovação de histórico acontece no banco (`importar_bmm_historico`), só admin/gerente geral, sempre auditada.
 */
import type { BmmItem } from "./norauto-bmm-pdf";
import { isQqpVigente } from "./qqp-vigencia";

export interface QqpHist { id: string; linha: string; descricao: string; preco_unitario: number | null; preco_unitario_aditivo: number | null; vigencia_competencia: string | null }
export interface ItemHist { qqp_item_id: string; linha: string; quantidade: number; valor: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const palavras = (s: string) => new Set(s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 4));
export const precoQqp = (q: Pick<QqpHist, "preco_unitario" | "preco_unitario_aditivo">) => Number(q.preco_unitario_aditivo ?? q.preco_unitario ?? 0);

/** Liga as linhas do BMM ao QQP vigente na competência; linhas sem valor e sem quantidade são ignoradas. */
export function ligarItensQqp(itens: BmmItem[], qqp: QqpHist[], competencia: string | null): { itens: ItemHist[]; naoLigados: BmmItem[] } {
  const vigentes = qqp.filter((q) => isQqpVigente(q, competencia));
  const por = new Map<string, ItemHist>();
  const naoLigados: BmmItem[] = [];
  for (const it of itens) {
    if (!(it.total > 0) && !(it.quantidade > 0)) continue;
    let cands = vigentes.filter((q) => Math.abs(precoQqp(q) - it.valorUnitario) <= 0.01);
    if (cands.length > 1) {
      const w = palavras(it.descricao);
      const comuns = cands.map((q) => ({ q, n: [...palavras(q.descricao)].filter((x) => w.has(x)).length }));
      const max = Math.max(...comuns.map((c) => c.n));
      cands = max > 0 ? comuns.filter((c) => c.n === max).map((c) => c.q) : [];
    }
    if (cands.length !== 1) { naoLigados.push(it); continue; }
    const q = cands[0]!;
    const cur = por.get(q.id) ?? { qqp_item_id: q.id, linha: q.linha, quantidade: 0, valor: 0 };
    cur.quantidade = r3(cur.quantidade + it.quantidade);
    cur.valor = r2(cur.valor + it.total);
    por.set(q.id, cur);
  }
  return { itens: [...por.values()], naoLigados };
}

/** Pronto para entrar como histórico aprovado? */
export function situacaoHistorico(a: {
  contractId: string | null; competencia: string | null; periodoFim: string | null; hoje: string;
  criticas: number; naoLigados: number; itens: ItemHist[]; totalBmm: number;
  medicaoMes: { status: string; temItens: boolean } | null; jaLancado: boolean;
}): { pronto: boolean; motivo: string } {
  const nao = (motivo: string) => ({ pronto: false, motivo });
  if (!a.contractId) return nao("Escolha o contrato");
  if (!a.competencia || !a.periodoFim) return nao("Não identifiquei o mês do boletim");
  if (a.periodoFim >= a.hoje) return nao("Mês ainda não terminou — use a importação normal");
  if (a.jaLancado) return nao("Este BMM já foi lançado — não será lançado de novo");
  if (a.medicaoMes && (a.medicaoMes.status !== "rascunho" || a.medicaoMes.temItens)) return nao(`Já existe medição de ${a.competencia} com valores ou em aprovação`);
  if (a.criticas > 0) return nao("Divergência crítica no boletim");
  if (a.naoLigados > 0) return nao(`${a.naoLigados} linha(s) do BMM sem linha correspondente no QQP — cadastre ou ajuste o QQP`);
  if (!a.itens.length) return nao("O boletim não tem linhas com valor");
  const soma = r2(a.itens.reduce((s, i) => s + i.valor, 0));
  if (Math.abs(soma - a.totalBmm) > 0.01) return nao(`Soma das linhas (${soma.toFixed(2)}) difere do total do BMM (${a.totalBmm.toFixed(2)})`);
  return { pronto: true, motivo: "Pronto para entrar como histórico aprovado" };
}

export type SituacaoProximo = "a gerar" | "gerado" | "em aprovação" | "aguardando liberação" | "liberado" | "enviado";
/** Situação do próximo BMM de um contrato (painel de acompanhamento). */
export function situacaoProximoBmm(a: { enviado: boolean; medicaoStatus: string | null; liberado: boolean }): SituacaoProximo {
  if (a.enviado) return "enviado";
  if (!a.medicaoStatus || a.medicaoStatus === "rejeitado") return "a gerar";
  if (a.medicaoStatus === "rascunho") return "gerado";
  if (a.medicaoStatus !== "aprovado") return "em aprovação";
  return a.liberado ? "liberado" : "aguardando liberação";
}
