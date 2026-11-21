// Regras da área do cliente com a Nora (browser-safe; espelhadas no servidor). Decisões só por clique.
export const NOTA_MIN = 1, NOTA_MAX = 5;
/** Dias após a conclusão em que a O.S. ainda pode ser avaliada pelo cliente. */
export const DIAS_AVALIACAO = 30;

const norm = (e: string | null | undefined) => String(e ?? "").trim().toLowerCase();

/** Qualquer e-mail do contrato que confirmou o código por e-mail autoriza O.S./avarias. */
export function podeAutorizar(emailVerificado: string | null | undefined) {
  return norm(emailVerificado).includes("@");
}

export type ItemAutorizacao = { descricao: string; quantidade: number; valorUnitario: number | null };
/** Total = soma dos itens com valor; sem itens com valor, usa o valor da O.S.; sem nada, null ("—"). */
export function totalAutorizacao(itens: ItemAutorizacao[], valorOs: number | null) {
  const comValor = itens.filter((i) => i.valorUnitario != null);
  if (comValor.length) return Math.round(comValor.reduce((t, i) => t + i.quantidade * (i.valorUnitario as number), 0) * 1000) / 1000;
  return valorOs;
}

export function validarAvaliacao(nota: unknown, comentario: unknown): string | null {
  const n = Number(nota);
  if (!Number.isInteger(n) || n < NOTA_MIN || n > NOTA_MAX) return "Escolha uma nota de 1 a 5.";
  if (String(comentario ?? "").length > 1000) return "Comentário muito longo (máximo 1000 letras).";
  return null;
}

export function osAvaliavel(os: { status: string; concluida_em: string | null }, jaAvaliada: boolean, agora = Date.now()) {
  if (jaAvaliada || os.status !== "concluida" || !os.concluida_em) return false;
  return agora - Date.parse(os.concluida_em) <= DIAS_AVALIACAO * 86_400_000;
}

/** Aguardando o cliente: O.S. aberta/em execução sem decisão registrada. */
export function osAutorizavel(os: { status: string }, jaDecidida: boolean) {
  return !jaDecidida && ["aberta", "em_execucao"].includes(os.status);
}

export function validarDecisao(decisao: unknown, motivo: unknown): string | null {
  if (decisao !== "autorizada" && decisao !== "recusada") return "Escolha autorizar ou recusar.";
  if (decisao === "recusada" && String(motivo ?? "").trim().length < 3) return "Informe o motivo da recusa.";
  return null;
}
