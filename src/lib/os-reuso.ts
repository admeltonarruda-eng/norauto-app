// Reaproveitamento em 30 dias (browser-safe): quando reusar o orçamento/OC/fotos da última O.S. do mesmo
// modelo + mesmo plano, quando pedir confirmação e quando descartar — com justificativa curta por decisão
// e o "aprendizado" calculado só do histórico de decisões (regras e limites visíveis, sem caixa-preta).
// O banco (manut_os_reuso_aplicar) repete as travas duras: janela, validade, modelo/plano, fornecedor ativo e a regra aprendida.

export const REUSO = {
  /** Janela de reaproveitamento, contada da aprovação do orçamento original. */
  janelaDias: 30,
  /** Aviso de janela quase vencendo. */
  avisoDias: 5,
  /** Quantas decisões recentes do mesmo modelo/plano/fornecedor o aprendizado olha. */
  ultimasDecisoes: 5,
  /** Exceções (descartes/desfeitos) entre as últimas decisões que tiram o automático. */
  excecoesParaConfirmar: 2,
  /** Descartes seguidos da mesma origem que fazem o sistema parar de sugerir essa origem. */
  descartesParaParar: 3,
  /** Diferença NF × OC na origem (R$) que pede confirmação. */
  toleranciaCusto: 0.01,
} as const;

export type DecisaoReuso = "reusar" | "confirmar" | "descartar" | "sem_origem";
export type AcaoReuso = "aplicado_auto" | "confirmado" | "descartado" | "desfeito";
export type Motivo = { codigo: string; efeito: "ok" | "confirmar" | "descartar" | "aviso"; texto: string };

export type AlvoReuso = {
  os_id: string; tipo: string; status: string; modelo: string | null; planos: string[];
  limite_alcada?: number | null; qtd_orcamentos: number; tem_aprovado: boolean;
};
export type CandidatoReuso = {
  orcamento_id: string; os_id: string; os_numero: number; os_status: string; modelo: string | null; planos: string[];
  fornecedor: string; fornecedor_ativo: boolean; aprovado_em: string; reuso_base_em?: string | null; validade: string | null;
  total_oc: number; qtd_itens: number; qtd_fotos: number; custo_final?: number | null; custo_final_oc?: number | null; reuso_origem_numero?: number | null;
};
export type RegistroReuso = {
  os_id: string; chave: string; fornecedor: string | null; acao: AcaoReuso; origem_orcamento_id: string | null; created_at: string;
};

export const normModelo = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
export const chavePlanos = (planos: string[] | null | undefined) =>
  [...new Set((planos ?? []).map((p) => p.trim().toUpperCase()).filter(Boolean))].sort().join("+");
/** Mesma chave do SQL `manut_reuso_chave`: modelo normalizado | planos ordenados. */
export const chaveReuso = (modelo: string | null | undefined, planos: string[] | null | undefined) => `${normModelo(modelo)}|${chavePlanos(planos)}`;
const normNome = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

const DIA = 86_400_000;
const hojeSp = (agora: Date) => new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
/** Data no fuso de São Paulo (datas puras "aaaa-mm-dd" ficam como estão). */
const dataBr = (iso: string) => (iso.length <= 10 ? iso : hojeSp(new Date(iso))).slice(0, 10).split("-").reverse().join("/");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Data em que a janela foi aberta (o reuso de um reuso herda a data do orçamento original). */
export const baseDoCandidato = (c: Pick<CandidatoReuso, "aprovado_em" | "reuso_base_em">) => c.reuso_base_em ?? c.aprovado_em;
export const diasDesde = (iso: string, agora: Date) => Math.floor((agora.getTime() - new Date(iso).getTime()) / DIA);

/** Origem mais recente do mesmo modelo + plano (não a própria O.S., nem cancelada), ainda na janela de 30 dias. */
export function escolherOrigem<T extends CandidatoReuso>(alvo: AlvoReuso, candidatos: T[], agora: Date = new Date()): T | null {
  const chave = chaveReuso(alvo.modelo, alvo.planos);
  const ok = candidatos.filter((c) => c.os_id !== alvo.os_id && c.os_status !== "cancelada" && chaveReuso(c.modelo, c.planos) === chave);
  const ordenar = (l: T[]) => [...l].sort((a, b) => baseDoCandidato(b).localeCompare(baseDoCandidato(a)) || b.aprovado_em.localeCompare(a.aprovado_em));
  const naJanela = ordenar(ok.filter((c) => diasDesde(baseDoCandidato(c), agora) <= REUSO.janelaDias));
  return naJanela[0] ?? ordenar(ok)[0] ?? null;
}

/** Histórico do mesmo modelo/plano + fornecedor, mais recente primeiro. */
export function historicoDaChave(historico: RegistroReuso[], chave: string, fornecedor: string | null | undefined) {
  const f = normNome(fornecedor);
  return historico.filter((h) => h.chave === chave && normNome(h.fornecedor) === f).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

const ehExcecao = (a: AcaoReuso) => a === "descartado" || a === "desfeito";

/** Regras aprendidas para um modelo/plano + fornecedor, com o efeito atual e números que explicam o porquê. */
export function aprendizado(historico: RegistroReuso[], chave: string, fornecedor: string | null | undefined, origemId?: string | null) {
  const h = historicoDaChave(historico, chave, fornecedor);
  const conta = (a: AcaoReuso) => h.filter((x) => x.acao === a).length;
  const recentes = h.slice(0, REUSO.ultimasDecisoes);
  const excRecentes = recentes.filter((x) => ehExcecao(x.acao)).length;
  const daOrigem = origemId ? h.filter((x) => x.origem_orcamento_id === origemId) : [];
  let seguidos = 0;
  for (const x of daOrigem) { if (x.acao === "descartado") seguidos++; else break; }
  const exigeConfirmacao = excRecentes >= REUSO.excecoesParaConfirmar;
  const pararOrigem = seguidos >= REUSO.descartesParaParar;
  return {
    total: h.length, automaticos: conta("aplicado_auto"), confirmados: conta("confirmado"), descartados: conta("descartado"), desfeitos: conta("desfeito"),
    recentes: recentes.length, excecoesRecentes: excRecentes, descartesSeguidosOrigem: seguidos, exigeConfirmacao, pararOrigem,
    efeito: pararOrigem ? `Origem descartada ${seguidos} vezes seguidas: não é mais sugerida até haver nova cotação aprovada.`
      : exigeConfirmacao ? `${excRecentes} das últimas ${recentes.length} decisões foram exceções: o reuso pede confirmação em vez de ser automático.`
      : h.length ? `Sem exceções suficientes (${excRecentes} de ${recentes.length}): o reuso segue automático dentro da janela.`
      : "Ainda sem histórico: vale a regra padrão (automático dentro da janela).",
  };
}

/** Decide o que fazer com o reaproveitamento e explica cada critério em uma linha. */
export function decidirReuso(alvo: AlvoReuso, origem: CandidatoReuso | null, historico: RegistroReuso[], agora: Date = new Date()) {
  const m: Motivo[] = [];
  const add = (codigo: string, efeito: Motivo["efeito"], texto: string) => m.push({ codigo, efeito, texto });
  const fim = (decisao: DecisaoReuso) => {
    const chave = m.find((x) => x.efeito === "descartar") ?? m.find((x) => x.efeito === "confirmar");
    const justificativa = decisao === "reusar" && origem
      ? `Reuso automático da O.S. nº ${origem.os_numero}: mesmo modelo e plano, aprovada há ${diasDesde(baseDoCandidato(origem), agora)} dia(s), ${origem.fornecedor}, ${brl(origem.total_oc)}.`
      : decisao === "confirmar" ? `Pede confirmação: ${chave?.texto ?? "critério de cautela"}`
      : decisao === "descartar" ? `Não reaproveitar: ${chave?.texto ?? "fora das regras"}`
      : chave?.texto ?? "Nenhuma O.S. do mesmo modelo e plano aprovada nos últimos 30 dias.";
    return { decisao, motivos: m, justificativa, origem };
  };

  if (alvo.tipo !== "preventiva") { add("tipo", "descartar", "Reaproveitamento vale só para preventiva."); return fim("descartar"); }
  if (alvo.status === "concluida" || alvo.status === "cancelada") { add("encerrada", "descartar", "A O.S. já está encerrada."); return fim("descartar"); }
  if (alvo.tem_aprovado) { add("ja_aprovada", "descartar", "Esta O.S. já tem compra aprovada."); return fim("descartar"); }
  if (!origem) { add("sem_origem", "aviso", `Nenhuma O.S. do mesmo modelo e plano (${normModelo(alvo.modelo) || "modelo não informado"} · ${chavePlanos(alvo.planos) || "sem plano"}) aprovada nos últimos ${REUSO.janelaDias} dias.`); return fim("sem_origem"); }

  add("mesmo_modelo_plano", "ok", `Mesmo modelo e plano: ${normModelo(origem.modelo)} · ${chavePlanos(origem.planos)} (O.S. nº ${origem.os_numero}).`);
  const base = baseDoCandidato(origem);
  const dias = diasDesde(base, agora);
  const vence = new Date(new Date(base).getTime() + REUSO.janelaDias * DIA).toISOString();
  if (dias > REUSO.janelaDias) add("janela", "descartar", `Aprovado há ${dias} dias — passa da janela de ${REUSO.janelaDias} dias.`);
  else if (REUSO.janelaDias - dias <= REUSO.avisoDias) add("janela", "aviso", `Aprovado há ${dias} dia(s): janela vence em ${dataBr(vence)}.`);
  else add("janela", "ok", `Aprovado há ${dias} dia(s): dentro da janela (até ${dataBr(vence)}).`);
  if (origem.reuso_origem_numero) add("cadeia", "ok", `A origem já era reuso da O.S. nº ${origem.reuso_origem_numero}: a janela conta da aprovação original.`);

  const hoje = hojeSp(agora);
  if (origem.validade && origem.validade < hoje) add("validade", "descartar", `Orçamento venceu em ${dataBr(origem.validade)}.`);
  else if (origem.validade) add("validade", "ok", `Orçamento válido até ${dataBr(origem.validade)}.`);
  else add("validade", "ok", `Orçamento sem validade escrita: vale a janela de ${REUSO.janelaDias} dias.`);

  if (!origem.fornecedor_ativo) add("fornecedor", "descartar", `Fornecedor ${origem.fornecedor} foi excluído do cadastro.`);
  else add("fornecedor", "ok", `Fornecedor ativo: ${origem.fornecedor}.`);

  const chave = chaveReuso(alvo.modelo, alvo.planos);
  const ap = aprendizado(historico, chave, origem.fornecedor, origem.orcamento_id);
  if (ap.pararOrigem) add("aprendido_parar", "descartar", `Aprendido: esta origem foi descartada ${ap.descartesSeguidosOrigem} vezes seguidas.`);
  if (historico.some((h) => h.os_id === alvo.os_id && ehExcecao(h.acao))) add("descartado_aqui", "confirmar", "O reuso já foi descartado ou desfeito nesta O.S.");
  if (ap.exigeConfirmacao) add("aprendido_confirmar", "confirmar", `Aprendido: ${ap.excecoesRecentes} das últimas ${ap.recentes} decisões deste modelo/plano com ${origem.fornecedor} foram exceções.`);
  if (alvo.qtd_orcamentos > 0) add("cotacao_propria", "confirmar", `Esta O.S. já tem cotação própria (${alvo.qtd_orcamentos} orçamento(s)).`);
  if (origem.custo_final != null && origem.custo_final_oc != null && Math.abs(origem.custo_final - origem.custo_final_oc) > REUSO.toleranciaCusto)
    add("custo_origem", "confirmar", `Na origem a NF (${brl(origem.custo_final)}) ficou diferente da OC (${brl(origem.custo_final_oc)}).`);
  if ((alvo.limite_alcada ?? 0) > 0 && origem.total_oc > Number(alvo.limite_alcada) + 0.009)
    add("alcada", "confirmar", `Total ${brl(origem.total_oc)} acima da alçada de ${brl(Number(alvo.limite_alcada))}.`);
  add("conteudo", "ok", `Copia ${origem.qtd_itens} item(ns) da ordem de compra e ${origem.qtd_fotos} foto(s) das peças, marcados como reuso.`);

  if (m.some((x) => x.efeito === "descartar")) return fim("descartar");
  if (m.some((x) => x.efeito === "confirmar")) return fim("confirmar");
  return fim("reusar");
}

export const ROTULO_ACAO: Record<AcaoReuso, string> = {
  aplicado_auto: "Aplicado automaticamente", confirmado: "Confirmado", descartado: "Descartado", desfeito: "Desfeito",
};

/** Regras em uso, para o bloco de aprendizado mostrar exatamente o que o sistema considera. */
export const REGRAS_TEXTO = [
  `Copia sozinho o orçamento como rascunho (a OC só sai após nova conferência e aprovação) quando a origem é do mesmo modelo + mesmo plano, aprovada há até ${REUSO.janelaDias} dias, orçamento dentro da validade e fornecedor ativo.`,
  `Pede confirmação quando esta O.S. já tem cotação própria, a origem teve NF diferente da OC, o total passa da alçada ou o reuso já foi descartado aqui.`,
  `Aprende: se ${REUSO.excecoesParaConfirmar} das últimas ${REUSO.ultimasDecisoes} decisões do mesmo modelo/plano/fornecedor forem descartes ou desfeitos, o automático vira confirmação; volta sozinho quando as exceções saem dessa janela.`,
  `Para de sugerir uma origem descartada ${REUSO.descartesParaParar} vezes seguidas, até existir nova cotação aprovada.`,
  `Descarta quando passa dos ${REUSO.janelaDias} dias, o orçamento venceu ou o fornecedor foi excluído do cadastro.`,
];
