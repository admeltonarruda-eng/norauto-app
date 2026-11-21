/**
 * Importação em lote de BMs: identifica, para cada boletim, o contrato e a medição do mês.
 * Módulo puro (browser-safe e testável). O lançamento continua passando pelas mesmas
 * conferências e funções do servidor da importação individual.
 */
import { chaveContrato, type NorautoBmm } from "./norauto-bmm-pdf";

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const strip = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");

export interface ContratoLote { id: string; numero_contrato: string | null; cod_sap: string | null; cnpj: string | null; contratada: string | null }
export interface MedicaoLote { id: string; contract_id: string; competencia: string | null; status: string; periodo_fim: string }

export const EDITAVEIS_LOTE = ["rascunho", "enviado_fornecedor", "em_validacao_fiscal"];

/** Competência "OUT/2026" do boletim: mês de execução + ano do período. */
export function competenciaDoBmm(bmm: Pick<NorautoBmm, "mesExecucao" | "periodoInicio" | "periodoFim">): string | null {
  const ref = bmm.periodoFim ?? bmm.periodoInicio;
  const mes = strip(bmm.mesExecucao ?? "").slice(0, 3);
  if (MESES.includes(mes)) {
    const ano = ref?.slice(0, 4) ?? strip(bmm.mesExecucao).match(/\d{4}/)?.[0];
    return ano ? `${mes}/${ano}` : null;
  }
  return ref ? `${MESES[+ref.slice(5, 7) - 1]}/${ref.slice(0, 4)}` : null;
}

export type ContratoMatch = { contrato: ContratoLote | null; motivo: string };

/** Contrato pelo número (ou código SAP); empate entre números repetidos é resolvido pelo CNPJ. */
export function acharContrato(bmm: Pick<NorautoBmm, "numeroContrato" | "cnpj">, contratos: ContratoLote[]): ContratoMatch {
  const chave = chaveContrato(bmm.numeroContrato);
  const cnpj = digits(bmm.cnpj);
  const porNumero = chave
    ? contratos.filter((c) => chaveContrato(c.numero_contrato) === chave || chaveContrato(c.cod_sap) === chave)
    : [];
  if (porNumero.length === 1) return { contrato: porNumero[0], motivo: "Número do contrato" };
  if (porNumero.length > 1) {
    const porCnpj = cnpj ? porNumero.filter((c) => digits(c.cnpj) === cnpj) : [];
    if (porCnpj.length === 1) return { contrato: porCnpj[0], motivo: "Número do contrato + CNPJ" };
    return { contrato: null, motivo: `Há ${porNumero.length} contratos com o número ${bmm.numeroContrato}; escolha o certo.` };
  }
  if (cnpj) {
    const porCnpj = contratos.filter((c) => digits(c.cnpj) === cnpj);
    if (porCnpj.length === 1) return { contrato: porCnpj[0], motivo: "CNPJ do cliente" };
  }
  return { contrato: null, motivo: bmm.numeroContrato ? `Contrato ${bmm.numeroContrato} não cadastrado.` : "O boletim não traz o número do contrato." };
}

export type MedicaoMatch = { medicao: MedicaoLote | null; motivo: string };

/** Medição do mês no contrato (ignora rejeitadas). */
export function acharMedicao(contractId: string, competencia: string | null, medicoes: MedicaoLote[]): MedicaoMatch {
  if (!competencia) return { medicao: null, motivo: "Não identifiquei o mês do boletim." };
  const doMes = medicoes.filter((m) => m.contract_id === contractId && m.status !== "rejeitado" &&
    (m.competencia ?? "").toUpperCase() === competencia.toUpperCase());
  if (doMes.length === 0) return { medicao: null, motivo: `Não há medição de ${competencia} neste contrato. Provisione o mês antes.` };
  if (doMes.length > 1) return { medicao: null, motivo: `Há ${doMes.length} medições de ${competencia} neste contrato; escolha a certa.` };
  return { medicao: doMes[0], motivo: competencia };
}

/** Situação da linha do lote antes de lançar. */
export function situacaoLinha(args: { medicao: MedicaoLote | null; criticas: number; jaImportado?: boolean }):
  { pronto: boolean; motivo: string } {
  const { medicao, criticas, jaImportado } = args;
  if (!medicao) return { pronto: false, motivo: "Escolha o contrato e a medição" };
  if (jaImportado) return { pronto: false, motivo: "Este BM já foi lançado nesta medição — não será lançado de novo" };
  if (!EDITAVEIS_LOTE.includes(medicao.status)) return { pronto: false, motivo: "Medição já passou da validação do fiscal" };
  if (criticas > 0) return { pronto: false, motivo: "Divergência crítica no boletim" };
  return { pronto: true, motivo: "Pronto para lançar" };
}

/** Já lançado = mesmo arquivo (hash) ou mesmo número de BM já lançado na mesma medição. */
export function bmJaLancado(args: { sha?: string | null; bmNumero?: string | null; measurementId: string | null },
  lancados: { arquivo_sha256: string | null; measurement_id: string | null; detalhe?: string | null; bm_numero?: string | null }[]): boolean {
  const { sha, bmNumero, measurementId } = args;
  if (!measurementId) return false;
  const norm = (x?: string | null) => (x ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return lancados.some((e) => e.measurement_id === measurementId &&
    ((!!sha && e.arquivo_sha256 === sha) || (!!norm(bmNumero) && norm(e.bm_numero) === norm(bmNumero))));
}

export type EventoFalha = { created_at: string; acao: string; arquivo_sha256: string; arquivo_nome: string; contract_id: string | null; competencia: string | null; detalhe: string | null };
/** Falhas ainda não resolvidas: o último evento do arquivo é "falhou" e ele nunca foi lançado. */
export function falhasPendentes(eventos: EventoFalha[]): EventoFalha[] {
  const por = new Map<string, EventoFalha[]>();
  for (const e of eventos) { const l = por.get(e.arquivo_sha256) ?? []; l.push(e); por.set(e.arquivo_sha256, l); }
  const out: EventoFalha[] = [];
  for (const l of por.values()) {
    if (l.some((e) => e.acao === "lancado")) continue;
    const ult = [...l].sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
    if (ult?.acao === "falhou") out.push(ult);
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Avisos do sino para BMM do leitor: mesmo critério da Conferência IA (saldo excedido, duplicidade). O leitor BMM não compara preço com o QQP. */
export function alertasEventoLote(e: { acao: string; detalhe?: string | null; divergencias?: { severidade: string; mensagem: string }[] | null }): ("preco" | "saldo" | "duplicado")[] {
  const t = new Set<"preco" | "saldo" | "duplicado">();
  for (const d of e.divergencias ?? []) {
    if (/^Saldo a realizar negativo/i.test(d.mensagem)) t.add("saldo");
    if (/^Placa repetida/i.test(d.mensagem)) t.add("duplicado");
    if (/preço|valor unitário fora/i.test(d.mensagem)) t.add("preco");
  }
  if (e.acao === "falhou" && /já foi lançado|já lançado/i.test(e.detalhe ?? "")) t.add("duplicado");
  return [...t];
}
