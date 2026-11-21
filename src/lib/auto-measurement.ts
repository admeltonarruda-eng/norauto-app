/**
 * Regras da medição automática e do envio no fechamento. Browser-safe e testável.
 * - Geração: só quando o contrato já tem uma medição aprovada ("dados suficientes");
 *   o rascunho repete o valor bruto do último mês aprovado e segue o fluxo normal de aprovação.
 * - Envio: na data de fechamento (BMM previsto), apenas medição APROVADA pelo gestor E LIBERADA
 *   pelo gerente geral (com o mesmo valor líquido aprovado), com e-mail do cliente.
 */
import { diffDias } from "./billing-status";
import { precoQqp, type QqpHist } from "./bmm-historico";
import { isQqpVigente } from "./qqp-vigencia";

export const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"] as const;
/** Dias antes do fechamento em que o rascunho automático é criado (tempo para aprovar). */
export const ANTECEDENCIA_GERACAO = 5;
export const MAX_DESTINATARIOS = 5;

export interface MedLike {
  id: string;
  status: string;
  periodo_inicio: string;
  periodo_fim: string;
  valor_bruto: number | null;
  competencia?: string | null;
  origem?: string | null;
}

export interface CycleLike {
  id: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  bmm_previsto: string | null;
  bmm_enviado_em: string | null;
  measurement_id: string | null;
}

export interface FrontLike {
  ativo: boolean;
  envio_automatico: boolean;
  envio_automatico_desde: string | null;
  email_cliente: string | null;
  email_copia_interna: string | null;
}

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

/** Separa uma lista de e-mails (vírgula, ponto e vírgula ou espaço), valida e remove repetidos. */
export function parseEmails(s: string | null | undefined): { validos: string[]; invalidos: string[] } {
  const validos: string[] = [];
  const invalidos: string[] = [];
  for (const raw of (s ?? "").split(/[,;\s]+/)) {
    const e = raw.trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL_RE.test(e)) invalidos.push(raw.trim());
    else if (!validos.includes(e)) validos.push(e);
  }
  return { validos, invalidos };
}

/** Destinatários finais: clientes + cópia interna, sem repetir, no máximo 5. */
export function destinatarios(front: Pick<FrontLike, "email_cliente" | "email_copia_interna">) {
  const cliente = parseEmails(front.email_cliente).validos;
  const interna = parseEmails(front.email_copia_interna).validos.filter((e) => !cliente.includes(e));
  return { cliente, interna, todos: [...cliente, ...interna].slice(0, MAX_DESTINATARIOS) };
}

export const competenciaDe = (periodoFim: string) => `${MESES[+periodoFim.slice(5, 7) - 1]}/${periodoFim.slice(0, 4)}`;

/** Último mês aprovado com valor (o mais recente pelo fim do período). */
export function ultimoAprovado(meds: MedLike[]): MedLike | null {
  return meds
    .filter((m) => m.status === "aprovado" && Number(m.valor_bruto) > 0)
    .sort((a, b) => b.periodo_fim.localeCompare(a.periodo_fim))[0] ?? null;
}

/** Medição correspondente ao ciclo de faturamento (vínculo direto ou período mais próximo, até 20 dias). */
export function medicaoDoCiclo(cycle: CycleLike, meds: MedLike[]): MedLike | null {
  if (cycle.measurement_id) return meds.find((m) => m.id === cycle.measurement_id) ?? null;
  if (!cycle.periodo_fim) return null;
  let best: MedLike | null = null;
  let bestDist = Infinity;
  for (const m of meds) {
    if (m.status === "rejeitado") continue;
    const dist = Math.abs(diffDias(m.periodo_fim, cycle.periodo_fim));
    if (dist <= 20 && dist < bestDist) { best = m; bestDist = dist; }
  }
  return best;
}

export type GeracaoAcao = "criar" | "preencher" | "nada";
export interface GeracaoDecisao { acao: GeracaoAcao; valor: number | null; base: string | null; motivo: string }

/** Decide se o sistema cria/preenche o rascunho do mês a partir do último aprovado. */
export function decidirGeracao(cycle: CycleLike, meds: MedLike[], hoje: string): GeracaoDecisao {
  const nada = (motivo: string): GeracaoDecisao => ({ acao: "nada", valor: null, base: null, motivo });
  if (cycle.bmm_enviado_em) return nada("Fechamento já enviado");
  if (!cycle.bmm_previsto || !cycle.periodo_fim) return nada("Ciclo sem data de fechamento");
  if (diffDias(cycle.bmm_previsto, hoje) > ANTECEDENCIA_GERACAO) return nada("Ainda fora da janela de geração");
  const ref = ultimoAprovado(meds);
  if (!ref) return nada("Sem medição aprovada para servir de base");
  const atual = medicaoDoCiclo(cycle, meds);
  const base = ref.competencia ?? competenciaDe(ref.periodo_fim);
  if (!atual) return { acao: "criar", valor: Number(ref.valor_bruto), base, motivo: `Repetindo o valor aprovado de ${base}` };
  if (atual.id === ref.id) return nada("Medição do mês já aprovada");
  if (atual.status === "rascunho" && !(Number(atual.valor_bruto) > 0)) {
    return { acao: "preencher", valor: Number(ref.valor_bruto), base, motivo: `Repetindo o valor aprovado de ${base}` };
  }
  return nada("Medição do mês já tem valores");
}

/** Liberação do gerente geral para enviar o BM ao cliente. */
export interface LiberacaoEnvio {
  decisao: "aprovado" | "recusado" | string;
  valor_liquido_aprovado: number | null;
  motivo?: string | null;
}

/** Situação da liberação do envio de uma medição aprovada (mesma regra no robô e nas telas). */
export function situacaoLiberacao(
  medicao: Pick<MedLike, "status"> & { valor_liquido?: number | null },
  liberacao: LiberacaoEnvio | null | undefined,
): { liberado: boolean; motivo: string } {
  if (medicao.status !== "aprovado") return { liberado: false, motivo: "Medição ainda não aprovada pelo gestor" };
  if (!liberacao) return { liberado: false, motivo: "Aguardando aprovação do gerente geral para envio" };
  if (liberacao.decisao === "recusado") {
    return { liberado: false, motivo: `Envio recusado pelo gerente geral${liberacao.motivo ? `: ${liberacao.motivo}` : ""}` };
  }
  if (liberacao.decisao !== "aprovado") return { liberado: false, motivo: "Aguardando aprovação do gerente geral para envio" };
  const atual = Math.round((Number(medicao.valor_liquido) || 0) * 100);
  const aprovado = Math.round((Number(liberacao.valor_liquido_aprovado) || 0) * 100);
  if (atual !== aprovado) return { liberado: false, motivo: "O valor mudou depois da liberação — o gerente geral precisa aprovar de novo" };
  return { liberado: true, motivo: "Liberado pelo gerente geral" };
}

export type EnvioAcao = "aguardar" | "ja_enviado" | "desligado" | "fora_janela" | "sem_destinatario" | "reter" | "aguardando_liberacao" | "enviar";
export interface EnvioDecisao { acao: EnvioAcao; motivo: string; destinatarios: string[] }

/** Decide o envio do fechamento por e-mail. Só envia medição aprovada e liberada pelo gerente geral. */
export function decidirEnvio(args: {
  cycle: CycleLike;
  front: FrontLike;
  medicao: (MedLike & { valor_liquido?: number | null }) | null;
  liberacao?: LiberacaoEnvio | null;
  frentesAtivasNoContrato: number;
  hoje: string;
}): EnvioDecisao {
  const { cycle, front, medicao, liberacao, frentesAtivasNoContrato, hoje } = args;
  const dest = destinatarios(front).todos;
  const r = (acao: EnvioAcao, motivo: string): EnvioDecisao => ({ acao, motivo, destinatarios: dest });
  if (cycle.bmm_enviado_em) return r("ja_enviado", "Fechamento já enviado");
  if (!front.ativo || !front.envio_automatico) return r("desligado", "Envio automático desligado nesta frente");
  if (!cycle.bmm_previsto) return r("aguardar", "Sem data de fechamento");
  if (front.envio_automatico_desde && cycle.bmm_previsto < front.envio_automatico_desde) {
    return r("fora_janela", "Fechamento anterior à ativação do envio automático");
  }
  if (diffDias(cycle.bmm_previsto, hoje) > 0) return r("aguardar", "Aguardando a data de fechamento");
  if (destinatarios(front).cliente.length === 0) return r("sem_destinatario", "Cadastre o e-mail do cliente na frente de faturamento");
  if (!cycle.measurement_id && frentesAtivasNoContrato > 1) {
    return r("reter", "Contrato com várias frentes: vincule a medição aprovada ao ciclo");
  }
  if (!medicao) return r("reter", "Não há medição para este fechamento");
  if (medicao.status !== "aprovado") return r("reter", "Medição ainda não aprovada — envio retido");
  const lib = situacaoLiberacao(medicao, liberacao);
  if (!lib.liberado) return r("aguardando_liberacao", lib.motivo);
  return r("enviar", "Medição aprovada e liberada pelo gerente geral");
}

export interface EnvioManualDecisao { pode: boolean; motivo: string; destinatarios: string[] }

/**
 * Envio imediato ("Enviar agora") de um BM já liberado. Ignora data de fechamento e a chave de
 * envio automático, mas exige medição aprovada, liberação válida do gerente geral, mês de faturamento
 * vinculado ainda não enviado e e-mail do cliente — mesma liberação usada pelo robô.
 */
export function decidirEnvioManual(args: {
  cycle: CycleLike | null;
  front: Pick<FrontLike, "ativo" | "email_cliente" | "email_copia_interna"> | null;
  medicao: Pick<MedLike, "status"> & { valor_liquido?: number | null };
  liberacao: LiberacaoEnvio | null | undefined;
}): EnvioManualDecisao {
  const { cycle, front, medicao, liberacao } = args;
  const dest = front ? destinatarios(front).todos : [];
  const r = (pode: boolean, motivo: string): EnvioManualDecisao => ({ pode, motivo, destinatarios: dest });
  const lib = situacaoLiberacao(medicao, liberacao);
  if (!lib.liberado) return r(false, lib.motivo);
  if (!cycle || !front) return r(false, "Vincule esta medição a um mês de faturamento do contrato");
  if (cycle.bmm_enviado_em) return r(false, "Este BM já foi enviado ao cliente");
  if (!front.ativo) return r(false, "A frente de faturamento deste mês está desativada");
  if (destinatarios(front).cliente.length === 0) return r(false, "Cadastre o e-mail do cliente na frente de faturamento");
  return r(true, "Liberado pelo gerente geral");
}

/**
 * Itens do rascunho automático: mesmas quantidades da medição base, preço do QQP vigente no mês (aditivo quando houver).
 * Se alguma linha da base não existir/estiver fora de vigência, devolve [] e o robô repete só o valor bruto (regra anterior).
 */
export function itensDoRascunho(base: { qqp_item_id: string; quantidade: number }[], qqp: QqpHist[], competencia: string | null): { qqp_item_id: string; quantidade: number; valor: number }[] {
  const out: { qqp_item_id: string; quantidade: number; valor: number }[] = [];
  for (const b of base) {
    const q = qqp.find((x) => x.id === b.qqp_item_id);
    if (!q || !isQqpVigente(q, competencia)) return [];
    const quantidade = Number(b.quantidade) || 0;
    out.push({ qqp_item_id: q.id, quantidade, valor: Math.round(quantidade * precoQqp(q) * 100) / 100 });
  }
  return out;
}
