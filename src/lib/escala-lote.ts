/**
 * Edição em lote das escalas de motoristas (módulo puro, testável).
 *
 * - `aplicarLote`: aplica só os campos escolhidos a cada escala selecionada.
 * - `ajustesEmLote`: gera os ajustes por dia (folga, férias, pegas do dia…)
 *   para várias escalas num período, filtrando dias da semana.
 */
import { conferirPegas, diaSemana, folgasPadrao, regraDoPadrao, somarDias, statusPadrao, type EscalaBase, type Segmento } from "./escala";

export interface CamposEscala extends EscalaBase {
  tipo: string;
  veiculo: string | null;
  placa: string | null;
  rota: string | null;
  ativo: boolean;
  observacoes: string | null;
  modelo_nome?: string | null;
}
export type PatchLote = Partial<Pick<CamposEscala, "horarios" | "padrao" | "folgas_semana" | "data_base" | "tipo" | "veiculo" | "placa" | "rota" | "inicio" | "fim" | "convencao_coletiva" | "ativo" | "observacoes">>;

const limpar = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Erro do lote (ou null). Padrão semanal pede o número certo de folgas; pegas precisam estar completas e em ordem. */
export function validarLote(p: PatchLote, n: number): string | null {
  if (!n) return "Selecione ao menos uma escala.";
  if (!Object.keys(p).length) return "Marque ao menos um campo para alterar.";
  if (p.padrao !== undefined) {
    if (!p.padrao) return "Escolha o padrão.";
    const r = regraDoPadrao(p.padrao);
    if (r.tipo === "semanal" && p.folgas_semana && p.folgas_semana.length !== r.folga) return `Marque ${r.folga} dia(s) de folga na semana.`;
  }
  if (p.horarios) {
    const erros = conferirPegas(p.horarios);
    if (erros.length) return erros[0];
  }
  if (p.inicio && p.fim && p.fim < p.inicio) return "O fim da vigência é antes do início.";
  return null;
}

/** Nova versão da escala com os campos do lote. Mudar padrão, folgas ou pegas desliga o nome do modelo. */
export function aplicarLote<E extends CamposEscala>(e: E, p: PatchLote): E {
  const out: E = { ...e };
  if (p.padrao !== undefined) {
    out.padrao = p.padrao;
    const r = regraDoPadrao(p.padrao);
    out.folgas_semana = r.tipo === "semanal" ? (p.folgas_semana ?? (e.padrao === p.padrao ? e.folgas_semana : folgasPadrao(r))) : [];
    if (p.padrao === "5x2" && p.tipo === undefined) out.tipo = "adm";
    if (p.padrao === "sob_demanda" && p.tipo === undefined) out.tipo = "eventual";
  } else if (p.folgas_semana !== undefined && regraDoPadrao(e.padrao).tipo === "semanal") out.folgas_semana = [...p.folgas_semana].sort();
  if (p.horarios !== undefined) out.horarios = p.horarios.filter((s) => s.inicio && s.fim).map((s) => ({ inicio: s.inicio, fim: s.fim }));
  if (p.data_base !== undefined && p.data_base) out.data_base = p.data_base;
  if (p.tipo !== undefined) out.tipo = p.tipo;
  if (p.veiculo !== undefined) out.veiculo = limpar(p.veiculo);
  if (p.placa !== undefined) out.placa = limpar(p.placa)?.toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
  if (p.rota !== undefined) out.rota = limpar(p.rota);
  if (p.inicio !== undefined) out.inicio = p.inicio || null;
  if (p.fim !== undefined) out.fim = p.fim || null;
  if (p.convencao_coletiva !== undefined) out.convencao_coletiva = p.convencao_coletiva;
  if (p.ativo !== undefined) out.ativo = p.ativo;
  if (p.observacoes !== undefined) out.observacoes = limpar(p.observacoes);
  if (p.padrao !== undefined || p.folgas_semana !== undefined || p.horarios !== undefined) out.modelo_nome = null;
  return out;
}

export type TipoLoteDia = "folga" | "trabalho" | "ferias" | "afastamento" | "treinamento" | "horario" | "padrao";
export interface PedidoAjustesLote {
  escalas: (EscalaBase & { id: string })[];
  de: string;
  ate: string;
  /** Dias da semana (0 = domingo). Vazio = todos. */
  dias: number[];
  tipo: TipoLoteDia;
  /** Pegas do dia (para "horario" e "trabalho"). */
  horarios?: Segmento[];
  /** Só nos dias em que a escala já trabalha pelo padrão. */
  soTrabalho?: boolean;
  observacao?: string | null;
}
export interface LinhaAjuste { escala_id: string; data: string; tipo: string; observacao: string | null; horarios: Segmento[] | null }
export const LIMITE_DIAS_LOTE = 366;

/** Gera os ajustes do lote. "padrao" devolve só as datas a apagar (voltar ao padrão). */
export function ajustesEmLote(p: PedidoAjustesLote): { gravar: LinhaAjuste[]; apagar: { escala_id: string; data: string }[]; erro: string | null } {
  const vazio = { gravar: [], apagar: [] };
  if (!p.escalas.length) return { ...vazio, erro: "Selecione ao menos um motorista." };
  if (!p.de || !p.ate || p.ate < p.de) return { ...vazio, erro: "Informe o período (o fim não pode ser antes do início)." };
  const datas: string[] = [];
  for (let d = p.de; d <= p.ate; d = somarDias(d, 1)) {
    if (datas.length >= LIMITE_DIAS_LOTE) return { ...vazio, erro: `Período máximo de ${LIMITE_DIAS_LOTE} dias por lançamento.` };
    if (!p.dias.length || p.dias.includes(diaSemana(d))) datas.push(d);
  }
  const pegas = (p.horarios ?? []).filter((s) => s.inicio && s.fim);
  if (p.tipo === "horario" && !pegas.length) return { ...vazio, erro: "Informe as pegas (entrada e saída) do dia." };
  if (pegas.length) {
    const erros = conferirPegas(pegas);
    if (erros.length) return { ...vazio, erro: erros[0] };
  }
  const gravar: LinhaAjuste[] = [];
  const apagar: { escala_id: string; data: string }[] = [];
  for (const e of p.escalas) for (const data of datas) {
    const st = statusPadrao(e, data);
    if (!st) continue; // fora da vigência
    if (p.soTrabalho && st !== "T") continue;
    if (p.tipo === "padrao") apagar.push({ escala_id: e.id, data });
    else gravar.push({
      escala_id: e.id, data, tipo: p.tipo, observacao: p.observacao?.trim() || null,
      horarios: (p.tipo === "horario" || p.tipo === "trabalho") && pegas.length ? pegas : null,
    });
  }
  if (!gravar.length && !apagar.length) return { ...vazio, erro: "Nenhum dia do período se encaixa nos filtros." };
  return { gravar, apagar, erro: null };
}
