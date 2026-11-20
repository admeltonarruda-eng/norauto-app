import { corrigirGrafia } from "./os-conformidade";
// Regras do plano de manutenção (browser-safe, sem dependências).

/** Identidade exibida; os registros e arquivos originais permanecem intactos. */
/** Apresentação: marca Norauto e grafia técnica corrigida (o texto de origem fica intacto no banco). */
export function textoNorauto(texto: string): string {
  return corrigirGrafia(texto.replace(/cattani/gi, "Norauto"));
}

export type Condicao = "todos" | "zero_km" | "cambio_mineral" | "cambio_zf" | "acessibilidade" | "cattani";

export type Plano = {
  codigo: string;
  nome: string;
  intervalo_km: number | null;
  intervalo_meses: number | null;
  /** Prazo em dias (ex.: lavagem a cada 30 dias); quando preenchido, o prazo do veículo não se aplica. */
  intervalo_dias?: number | null;
  unica_vez: boolean;
  condicao: Condicao;
  abre_junto_com: string | null;
  ativo: boolean;
  /** Tipos de veículo a que o plano se aplica; vazio/nulo = todos. */
  grupos?: string[] | null;
  /** Palavras exigidas no modelo/montadora (ex.: IVECO); vazio/nulo = qualquer modelo do tipo. */
  modelos?: string[] | null;
  /** Plano tirado do manual do veículo: vale só para veículos desse manual, e só depois de o manual ser aprovado. */
  manual_id?: string | null;
  /** Plano geral (Norauto) que deixa de valer quando o manual aprovado do veículo cobre toda a mecânica. */
  substituido_por_manual?: boolean | null;
};

/** Manual do veículo já resolvido (escolhido na placa ou pelo modelo) — ver `manut-manuais`. */
export type ManualDoVeiculo = { id: string; aprovado: boolean; substitui_gerais: boolean; codigo?: string; nome?: string; link_url?: string | null; arquivo_path?: string | null; escolhido?: boolean };
/** Ajuste vigente de um plano numa placa: incluir, excluir ou mudar o intervalo (sempre com motivo, no banco). */
export type AjustePlano = { plano_codigo: string; acao: "incluir" | "excluir" | "ajustar"; intervalo_km: number | null; intervalo_meses: number | null };

// ───────── Tipo de veículo pelo modelo (padroniza a aplicação dos planos: o mesmo modelo recebe sempre os mesmos planos,
// mesmo quando o "tipo" do cadastro veio diferente na importação — ex.: Hilux "PICK-UP" ou em branco).
export type GrupoVeiculo = "leve" | "van" | "micro" | "onibus" | "moto";
export const GRUPO_LABEL: Record<GrupoVeiculo, string> = { leve: "Leves (carros, picapes, SUVs)", van: "Vans", micro: "Micro-ônibus", onibus: "Ônibus", moto: "Motos" };
export const GRUPO_CURTO: Record<GrupoVeiculo, string> = { leve: "Leves", van: "Vans", micro: "Micro-ônibus", onibus: "Ônibus", moto: "Motos" };
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Tipo do veículo para os planos: pelo modelo primeiro (padronizado), depois pelo tipo do cadastro; sem dados = leve. */
export function grupoVeiculo(v: { tipo?: string | null; modelo?: string | null; montadora?: string | null }): GrupoVeiculo {
  const m = semAcento(`${v.montadora ?? ""} ${v.modelo ?? ""}`);
  const t = semAcento(v.tipo ?? "");
  if (/\(MOTOS\)|\b(CG|NXR|BROS|BIZ|POP|TITAN|FAN|XRE|FACTOR|FAZER|LANDER)\b/.test(m) || t.startsWith("MOTO")) return "moto";
  if (/VOLARE|GRAN MICRO|GRAN MINI|\bSENIOR\b|MICRO ?ONIBUS|MICROONIBUS/.test(m) || t.includes("MICRO")) return "micro";
  if (/\b(DUCATO|MASTER|SPRINTER|DAILY|HIACE|TRANSIT|BOXER|JUMPER|KOMBI)\b/.test(m) || t === "VAN") return "van";
  if (/\(CAMINHOES\)|\b(BUS|MPOLO|COMIL|IDEALE|VERSATILE|WORKER|ELLO|PARADISO|VIAGGIO|TORINO|APACHE)\b/.test(m) || t.includes("ONIBUS")) return "onibus";
  return "leve";
}

/** Chave do modelo para padronizar (espaços e caixa normalizados). */
export const modeloPadrao = (modelo: string | null | undefined) => semAcento(modelo ?? "") || "SEM MODELO";

/** O plano vale para este tipo/modelo de veículo? (não olha condição nem se está ativo) */
export function planoServeAoModelo(plano: Pick<Plano, "grupos" | "modelos">, v: { tipo?: string | null; modelo?: string | null; montadora?: string | null }): boolean {
  if (plano.grupos?.length && !plano.grupos.includes(grupoVeiculo(v))) return false;
  if (plano.modelos?.length) {
    const m = semAcento(`${v.montadora ?? ""} ${v.modelo ?? ""}`);
    if (!plano.modelos.some((k) => k.trim() && m.includes(semAcento(k)))) return false;
  }
  return true;
}

/** "Leves, Vans · modelo IVECO" ou "Todos os veículos". */
export function aplicacaoLabel(plano: Pick<Plano, "grupos" | "modelos">): string {
  const g = plano.grupos?.length ? plano.grupos.map((x) => GRUPO_CURTO[x as GrupoVeiculo] ?? x).join(", ") : "Todos os tipos";
  return plano.modelos?.length ? `${g} · modelo ${plano.modelos.join(" / ")}` : g;
}

export type VeiculoManut = {
  km_inicial: number;
  km_atual: number;
  zero_km: boolean;
  cambio: "mineral" | "zf" | "outro";
  acessibilidade: boolean;
  padrao_cattani: boolean;
  /** Tipo, modelo e montadora: definem quais planos servem ao veículo (grupoVeiculo). */
  tipo?: string | null;
  modelo?: string | null;
  montadora?: string | null;
  /** Entrada na frota (AAAA-MM-DD); base do cálculo por tempo quando não há histórico. */
  data_entrada?: string | null;
  /** Prazo por tempo escolhido para o veículo (6 ou 12 meses); vale para planos gerais recorrentes (não para os do manual). */
  intervalo_meses?: number | null;
  /** Manual do veículo (pelo modelo ou escolhido na placa). */
  manual?: ManualDoVeiculo | null;
  /** Ajustes vigentes dos planos nesta placa. */
  ajustes?: AjustePlano[] | null;
};

export const ajusteDoPlano = (v: Pick<VeiculoManut, "ajustes">, codigo: string): AjustePlano | null =>
  v.ajustes?.find((a) => a.plano_codigo === codigo) ?? null;

/**
 * O plano vale para esta placa? (não olha se está ativo nem a condição)
 * Ordem: ajuste da placa (excluir/incluir) → plano do manual (só o manual aprovado do veículo) →
 * plano geral substituído pelo manual aprovado que cobre toda a mecânica → tipo/modelo.
 */
export function planoServeAoVeiculo(plano: Pick<Plano, "codigo" | "grupos" | "modelos" | "manual_id" | "substituido_por_manual">, v: VeiculoManut): boolean {
  const aj = ajusteDoPlano(v, plano.codigo);
  if (aj?.acao === "excluir") return false;
  if (aj?.acao === "incluir") return true;
  if (plano.manual_id) return !!v.manual?.aprovado && v.manual.id === plano.manual_id;
  if (plano.substituido_por_manual && v.manual?.aprovado && v.manual.substitui_gerais) return false;
  return planoServeAoModelo(plano, v);
}

/** Plano com o intervalo ajustado nesta placa (quando houver ajuste). */
export function planoEfetivo<P extends Plano>(plano: P, v: VeiculoManut): P {
  const aj = ajusteDoPlano(v, plano.codigo);
  if (aj?.acao !== "ajustar") return plano;
  return {
    ...plano,
    intervalo_km: aj.intervalo_km ?? plano.intervalo_km,
    intervalo_meses: aj.intervalo_meses ?? plano.intervalo_meses,
    intervalo_dias: aj.intervalo_meses != null ? null : plano.intervalo_dias,
  };
}

/** O.S. concluída: km de fechamento, data de conclusão e os planos executados nela. */
export type OsHistorico = { km_fechamento: number | null; concluida_em?: string | null; planos: string[]; status: string };

export type SituacaoPlano = "vencido" | "proximo" | "em_dia" | "concluido";

export const TOLERANCIA_PADRAO_KM = 2000;
export const TOLERANCIA_PADRAO_DIAS = 30;

export function planoAplica(plano: Plano, v: VeiculoManut): boolean {
  if (!plano.ativo) return false;
  if (!planoServeAoVeiculo(plano, v)) return false;
  if (ajusteDoPlano(v, plano.codigo)?.acao === "incluir") return true;
  switch (plano.condicao) {
    case "todos": return true;
    case "zero_km": return v.zero_km;
    case "cambio_mineral": return v.cambio === "mineral";
    case "cambio_zf": return v.cambio === "zf";
    case "acessibilidade": return v.acessibilidade;
    case "cattani": return v.padrao_cattani;
  }
}

/** Maior km em que o plano foi executado (O.S. concluídas). */
export function ultimaExecucao(codigo: string, historico: OsHistorico[]): number | null {
  let max: number | null = null;
  for (const os of historico) {
    if (os.status !== "concluida" || os.km_fechamento == null || !os.planos.includes(codigo)) continue;
    if (max == null || os.km_fechamento > max) max = os.km_fechamento;
  }
  return max;
}

/** Data mais recente em que o plano foi executado (O.S. concluídas). */
export function ultimaExecucaoData(codigo: string, historico: OsHistorico[]): string | null {
  let max: string | null = null;
  for (const os of historico) {
    if (os.status !== "concluida" || !os.concluida_em || !os.planos.includes(codigo)) continue;
    const dia = os.concluida_em.slice(0, 10);
    if (max == null || dia > max) max = dia;
  }
  return max;
}

export function addMeses(iso: string, meses: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
}

export function addDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Antecedência do alerta "próximo" para prazos em dias: 1/4 do prazo, até 30 dias (lavagem de 30 dias → 7 dias). */
export function toleranciaDias(dias: number): number {
  return Math.min(TOLERANCIA_PADRAO_DIAS, Math.max(1, Math.floor(dias / 4)));
}

export function diffDias(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000);
}

export type Previsao = {
  codigo: string;
  proximoKm: number | null;
  faltamKm: number | null;
  ultimaKm: number | null;
  proximaData: string | null;
  faltamDias: number | null;
  situacao: SituacaoPlano;
};

const ORDEM_SIT: Record<SituacaoPlano, number> = { vencido: 0, proximo: 1, em_dia: 2, concluido: 3 };
const pior = (a: SituacaoPlano, b: SituacaoPlano): SituacaoPlano => (ORDEM_SIT[a] <= ORDEM_SIT[b] ? a : b);

/**
 * Próxima execução de um plano, por quilometragem e/ou por tempo.
 * - Única vez (MA): no km do plano, só para veículo 0 km e enquanto não executado.
 * - Recorrente por km: última execução + intervalo; sem histórico, o próximo múltiplo
 *   do intervalo acima do km de entrada do veículo (75.000, 150.000…).
 * - Por tempo: última execução (ou entrada na frota) + intervalo em meses.
 * - Com os dois intervalos, vence o que ocorrer primeiro (pior situação).
 */
export function preverPlano(
  plano: Plano,
  v: VeiculoManut,
  historico: OsHistorico[],
  tolerancia = TOLERANCIA_PADRAO_KM,
  hoje = new Date().toISOString().slice(0, 10),
): Previsao {
  const aj = ajusteDoPlano(v, plano.codigo);
  plano = planoEfetivo(plano, v);
  const ultimaKm = ultimaExecucao(plano.codigo, historico);
  const ultimaData = ultimaExecucaoData(plano.codigo, historico);

  let proximoKm: number | null = null;
  let faltamKm: number | null = null;
  let sitKm: SituacaoPlano | null = null;
  if (plano.intervalo_km != null) {
    if (plano.unica_vez) {
      proximoKm = ultimaKm != null || v.km_inicial >= plano.intervalo_km ? null : plano.intervalo_km;
    } else if (ultimaKm != null) {
      proximoKm = ultimaKm + plano.intervalo_km;
    } else {
      proximoKm = (Math.floor(v.km_inicial / plano.intervalo_km) + 1) * plano.intervalo_km;
    }
    if (proximoKm != null) {
      faltamKm = proximoKm - v.km_atual;
      sitKm = faltamKm <= 0 ? "vencido" : faltamKm <= tolerancia ? "proximo" : "em_dia";
    }
  }

  let proximaData: string | null = null;
  let faltamDias: number | null = null;
  let sitTempo: SituacaoPlano | null = null;
  // Prazo em dias do plano (lavagem) prevalece; senão o prazo do veículo (6/12 meses) vale para
  // planos gerais recorrentes; senão o prazo em meses do próprio plano. Planos do manual e prazos ajustados na placa
  // usam o prazo deles (o manual manda).
  const dias = plano.intervalo_dias ?? null;
  const prazoProprio = !!plano.manual_id || aj?.acao === "ajustar" && aj.intervalo_meses != null;
  const meses = dias != null ? null : !plano.unica_vez && v.intervalo_meses && !prazoProprio ? v.intervalo_meses : plano.intervalo_meses;
  if ((dias != null || meses != null) && !(plano.unica_vez && ultimaData != null)) {
    const base = ultimaData ?? v.data_entrada ?? null;
    if (base) {
      proximaData = dias != null ? addDias(base, dias) : addMeses(base, meses!);
      faltamDias = diffDias(hoje, proximaData);
      const tol = dias != null ? toleranciaDias(dias) : TOLERANCIA_PADRAO_DIAS;
      sitTempo = faltamDias <= 0 ? "vencido" : faltamDias <= tol ? "proximo" : "em_dia";
    }
  }

  let situacao: SituacaoPlano;
  if (sitKm == null && sitTempo == null) {
    situacao = plano.unica_vez ? "concluido" : "em_dia";
  } else if (sitKm != null && sitTempo != null) {
    situacao = pior(sitKm, sitTempo);
  } else {
    situacao = (sitKm ?? sitTempo)!;
  }
  return { codigo: plano.codigo, proximoKm, faltamKm, ultimaKm, proximaData, faltamDias, situacao };
}

export function preverVeiculo(
  planos: Plano[],
  v: VeiculoManut,
  historico: OsHistorico[],
  tolerancia = TOLERANCIA_PADRAO_KM,
  hoje?: string,
): Previsao[] {
  return planos.filter((p) => planoAplica(p, v)).map((p) => preverPlano(p, v, historico, tolerancia, hoje));
}

/** Pior situação do veículo (para o painel). */
export function situacaoVeiculo(prev: Previsao[]): SituacaoPlano {
  if (prev.some((p) => p.situacao === "vencido")) return "vencido";
  if (prev.some((p) => p.situacao === "proximo")) return "proximo";
  return "em_dia";
}

/**
 * Planos para abrir juntos numa O.S.: vencidos e próximos, mais os planos
 * que devem rodar junto (ex.: M2 abre na mesma O.S. do M1).
 */
export function planosParaOs(planos: Plano[], prev: Previsao[]): string[] {
  const set = new Set(prev.filter((p) => p.situacao === "vencido" || p.situacao === "proximo").map((p) => p.codigo));
  for (const cod of [...set]) {
    const junto = planos.find((p) => p.codigo === cod)?.abre_junto_com;
    if (junto && planos.some((p) => p.codigo === junto && p.ativo)) set.add(junto);
  }
  const ordem = planos.map((p) => p.codigo);
  return [...set].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b));
}

export const SITUACAO_LABEL: Record<SituacaoPlano, string> = {
  vencido: "Vencido", proximo: "A vencer", em_dia: "Em dia", concluido: "Concluído",
};

export const CONDICAO_LABEL: Record<Condicao, string> = {
  todos: "Todos os veículos", zero_km: "Veículos 0 km (uma vez)", cambio_mineral: "Câmbio com óleo mineral",
  cambio_zf: "Câmbio ZF (sintético)", acessibilidade: "Com sistema de acessibilidade", cattani: "Padrão Norauto",
};

export const fmtKm = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("pt-BR")} km`);

export const fmtData = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—";

/** Intervalo do plano em texto: "A cada 25.000 km ou 6 meses", "Uma vez: 10.000 km". */
export function intervaloLabel(p: Plano): string {
  const partes: string[] = [];
  if (p.intervalo_km != null) partes.push(fmtKm(p.intervalo_km));
  if (p.intervalo_meses != null) partes.push(`${p.intervalo_meses} ${p.intervalo_meses === 1 ? "mês" : "meses"}`);
  if (p.intervalo_dias != null) partes.push(`${p.intervalo_dias} ${p.intervalo_dias === 1 ? "dia" : "dias"}`);
  const texto = partes.join(" ou ");
  return p.unica_vez ? `Uma vez: ${texto}` : `A cada ${texto}`;
}


/** Próxima preventiva agendada no encerramento de uma O.S. */
export type Agendamento = { codigo: string; nome: string; proximoKm: number | null; proximaData: string | null };

/**
 * Ao concluir uma O.S. preventiva, agenda a próxima execução de cada plano feito nela
 * (km e/ou prazo, o que vier primeiro), já contando esta O.S. como a última execução.
 * Planos de uma única vez (MA) não geram nova data no veículo 0 km; usados como revisão em veículo
 * que não se enquadra (ex.: MA em veículo usado), repetem pelo km do plano.
 */
export function agendarProximas(
  planos: Plano[],
  v: VeiculoManut,
  historico: OsHistorico[],
  os: { planos: string[]; km_fechamento: number; concluida_em: string },
): Agendamento[] {
  const hist: OsHistorico[] = [...historico, { status: "concluida", km_fechamento: os.km_fechamento, concluida_em: os.concluida_em, planos: os.planos }];
  const veic = { ...v, km_atual: Math.max(v.km_atual, os.km_fechamento) };
  const hoje = os.concluida_em.slice(0, 10);
  return planos
    .filter((p) => os.planos.includes(p.codigo))
    .map((p) => {
      // Plano de uma vez usado como revisão periódica (ex.: MA num veículo que não chegou 0 km):
      // a próxima repete pelo km do plano e pelo prazo do veículo, contados desta O.S.
      if (p.unica_vez && !planoAplica({ ...p, ativo: true }, veic)) {
        const dias = p.intervalo_dias ?? null;
        const meses = veic.intervalo_meses ?? p.intervalo_meses ?? null;
        return {
          codigo: p.codigo, nome: p.nome,
          proximoKm: p.intervalo_km != null ? os.km_fechamento + p.intervalo_km : null,
          proximaData: dias != null ? addDias(hoje, dias) : meses != null ? addMeses(hoje, meses) : null,
        };
      }
      const prev = preverPlano(p, veic, hist, TOLERANCIA_PADRAO_KM, hoje);
      return { codigo: p.codigo, nome: p.nome, proximoKm: prev.proximoKm, proximaData: prev.proximaData };
    })
    .filter((a) => a.proximoKm != null || a.proximaData != null);
}

/** "75.300 km ou 10/05/2027" */
export function agendamentoLabel(a: Pick<Agendamento, "proximoKm" | "proximaData">): string {
  return [a.proximoKm != null ? fmtKm(a.proximoKm) : null, a.proximaData ? fmtData(a.proximaData) : null].filter(Boolean).join(" ou ") || "—";
}

export const CATEGORIAS_CORRETIVA = [
  "Motor", "Câmbio / transmissão", "Freios", "Suspensão / direção", "Elétrica", "Ar-condicionado",
  "Pneus / rodas", "Carroceria / vidros", "Acessibilidade", "Arrefecimento", "Outro",
] as const;

export const CAUSAS_CORRETIVA: Record<string, string> = {
  falha: "Falha / defeito", quebra: "Quebra em operação", desgaste: "Desgaste prematuro",
  acidente: "Acidente / avaria", mau_uso: "Mau uso", outro: "Outro",
};

export const PRIORIDADE_LABEL: Record<string, string> = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente (veículo parado)" };

// ---------------------------------------------------------------------------------------------
// Plano do veículo e próxima preventiva na própria O.S. (acima das assinaturas)

/** Item do checklist copiado de uma O.S. para a próxima preventiva. */
export type ItemCopia = { plano_codigo: string | null; ordem: number; codigo: string | null; descricao: string; acao: string };

/**
 * Itens que a próxima preventiva repete: os mesmos itens desta O.S. dos planos que voltam
 * e os incluídos à mão; itens excluídos da O.S. não voltam, planos de uma única vez também não.
 */
export function itensDaProxima(itens: ItemCopia[], agendados: string[]): ItemCopia[] {
  if (!agendados.length) return [];
  return [...itens]
    .filter((i) => i.plano_codigo == null || agendados.includes(i.plano_codigo))
    .sort((a, b) => a.ordem - b.ordem)
    .map(({ plano_codigo, ordem, codigo, descricao, acao }) => ({ plano_codigo, ordem, codigo, descricao, acao }));
}

export type ProximaDaOs = {
  /** "agendada" = gravada no sistema na conclusão; "prevista" = O.S. ainda aberta (vale o hodômetro informado). */
  situacao: "agendada" | "prevista";
  agendamentos: Agendamento[];
  itens: ItemCopia[];
};

type OsParaProxima = {
  tipo: string; status: string; planos: string[]; proximas?: Agendamento[] | null;
  km_abertura: number | null; km_fechamento: number | null; concluida_em?: string | null;
};

/** Próxima preventiva de uma O.S.: a agendada na conclusão ou, com a O.S. aberta, a previsão pelo km informado e pela data de hoje. */
export function proximaPreventivaDaOs(
  planos: Plano[], v: VeiculoManut, historico: OsHistorico[], os: OsParaProxima, itens: ItemCopia[],
  opts: { km?: number | null; hoje?: string } = {},
): ProximaDaOs | null {
  if (os.tipo !== "preventiva" || os.status === "cancelada") return null;
  if (os.status === "concluida" && os.proximas) {
    return { situacao: "agendada", agendamentos: os.proximas, itens: itensDaProxima(itens, os.proximas.map((a) => a.codigo)) };
  }
  const km = Math.max(opts.km ?? 0, os.km_fechamento ?? 0, os.km_abertura ?? 0, 0);
  const data = (os.status === "concluida" && os.concluida_em ? os.concluida_em : opts.hoje ?? new Date().toISOString()).slice(0, 10);
  const ag = agendarProximas(planos, v, historico, { planos: os.planos, km_fechamento: km, concluida_em: data });
  return { situacao: "prevista", agendamentos: ag, itens: itensDaProxima(itens, ag.map((a) => a.codigo)) };
}

export type LinhaPlanoVeiculo = Previsao & { nome: string; intervalo: string; nestaOs: boolean };

/** Situação de um agendamento já gravado (km e/ou data), pelo hodômetro atual e pela data de hoje. */
export function previsaoDeAgendamento(a: Agendamento, kmAtual: number, hoje = new Date().toISOString().slice(0, 10), tolerancia = TOLERANCIA_PADRAO_KM): Previsao {
  const faltamKm = a.proximoKm != null ? a.proximoKm - kmAtual : null;
  const faltamDias = a.proximaData ? diffDias(hoje, a.proximaData) : null;
  const sitKm: SituacaoPlano | null = faltamKm == null ? null : faltamKm <= 0 ? "vencido" : faltamKm <= tolerancia ? "proximo" : "em_dia";
  const sitTempo: SituacaoPlano | null = faltamDias == null ? null : faltamDias <= 0 ? "vencido" : faltamDias <= TOLERANCIA_PADRAO_DIAS ? "proximo" : "em_dia";
  const situacao = sitKm && sitTempo ? pior(sitKm, sitTempo) : sitKm ?? sitTempo ?? "em_dia";
  return { codigo: a.codigo, proximoKm: a.proximoKm, faltamKm, ultimaKm: null, proximaData: a.proximaData, faltamDias, situacao };
}

/**
 * Plano de manutenção do veículo depois desta O.S.: os planos que se aplicam a ele, contando esta O.S. como executada;
 * os planos desta O.S. usam a próxima preventiva dela. Planos desta O.S. primeiro, depois o que vence antes.
 */
export function planoDoVeiculo(
  planos: Plano[], v: VeiculoManut, historico: OsHistorico[], os: { planos: string[]; km: number; data: string } | null,
  agendamentos: Agendamento[] = [],
): LinhaPlanoVeiculo[] {
  const hist = os ? [...historico, { status: "concluida", km_fechamento: os.km, concluida_em: os.data, planos: os.planos }] : historico;
  const veic = os ? { ...v, km_atual: Math.max(v.km_atual, os.km) } : v;
  const hoje = os?.data.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
  const ag = new Map(agendamentos.map((a) => [a.codigo, a]));
  const nesta = (c: string) => !!os?.planos.includes(c);
  return planos
    .filter((p) => planoAplica(p, veic) || (nesta(p.codigo) && ag.has(p.codigo)))
    .map((p) => {
      const a = nesta(p.codigo) ? ag.get(p.codigo) : undefined;
      const prev = a ? previsaoDeAgendamento(a, veic.km_atual, hoje) : preverPlano(p, veic, hist, TOLERANCIA_PADRAO_KM, hoje);
      return { ...prev, nome: textoNorauto(p.nome), intervalo: intervaloLabel(planoEfetivo(p, veic)), nestaOs: nesta(p.codigo) };
    })
    .sort((a, b) => Number(b.nestaOs) - Number(a.nestaOs) || ORDEM_SIT[a.situacao] - ORDEM_SIT[b.situacao]
      || (a.faltamKm ?? Infinity) - (b.faltamKm ?? Infinity) || (a.proximaData ?? "9999").localeCompare(b.proximaData ?? "9999"));
}

/** Próxima preventiva gravada no sistema na conclusão de uma O.S. (cópia dos itens dela). */
export type PreventivaAgendada = { id: string; veiculo_id: string; planos: string[]; itens: ItemCopia[]; created_at: string; origem_numero?: number | null };

type PlanoComItens = { codigo: string; ordem: number; itens: { codigo: string | null; descricao: string; acao: string }[] };

/**
 * Itens da nova O.S. preventiva: para cada plano escolhido, os mesmos itens da última O.S. que o agendou;
 * plano sem agendamento (ou sem itens copiados) usa o modelo do plano. Os itens incluídos à mão na O.S.
 * anterior voltam quando `extras` (sem repetir descrição).
 */
export function itensNovaPreventiva(sel: string[], planos: PlanoComItens[], agendadas: PreventivaAgendada[], extras = true) {
  const recentes = [...agendadas].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const usadas: PreventivaAgendada[] = [];
  const itens: ItemCopia[] = [];
  for (const p of planos.filter((x) => sel.includes(x.codigo))) {
    const ag = recentes.find((a) => a.planos.includes(p.codigo) && a.itens.some((i) => i.plano_codigo === p.codigo));
    const fonte = ag
      ? [...ag.itens].filter((i) => i.plano_codigo === p.codigo).sort((a, b) => a.ordem - b.ordem).map((i) => ({ codigo: i.codigo, descricao: i.descricao, acao: i.acao }))
      : p.itens;
    if (ag && !usadas.includes(ag)) usadas.push(ag);
    fonte.forEach((i, idx) => itens.push({ plano_codigo: p.codigo, ordem: p.ordem * 1000 + idx, codigo: i.codigo, descricao: i.descricao, acao: i.acao }));
  }
  const avulsos: ItemCopia[] = [];
  const vistos = new Set<string>();
  for (const ag of usadas) {
    for (const i of [...ag.itens].filter((x) => x.plano_codigo == null).sort((a, b) => a.ordem - b.ordem)) {
      const k = i.descricao.trim().toLowerCase();
      if (vistos.has(k)) continue;
      vistos.add(k);
      avulsos.push(i);
    }
  }
  if (extras) avulsos.forEach((i, idx) => itens.push({ plano_codigo: null, ordem: 900000 + idx, codigo: i.codigo ?? `A${idx + 1}`, descricao: i.descricao, acao: i.acao }));
  return { itens, origens: usadas, extras: avulsos.length };
}

/** Análise "planos por modelo": cada modelo (padronizado), o tipo que ele recebe, quantos veículos e quais planos ativos se aplicam. */
export function planosPorModelo(
  planos: Plano[], veiculos: (VeiculoManut & { modelo?: string | null; tipo?: string | null; montadora?: string | null })[],
): { modelo: string; grupo: GrupoVeiculo; veiculos: number; tiposCadastro: string[]; planos: string[] }[] {
  const mapa = new Map<string, { modelo: string; grupo: GrupoVeiculo; veiculos: number; tipos: Set<string>; planos: Set<string> }>();
  for (const v of veiculos) {
    const k = modeloPadrao(v.modelo);
    const e = mapa.get(k) ?? { modelo: k, grupo: grupoVeiculo(v), veiculos: 0, tipos: new Set<string>(), planos: new Set<string>() };
    e.veiculos++;
    e.tipos.add(v.tipo?.trim() || "em branco");
    // Por modelo: sem os ajustes de uma placa (esses ficam no plano da própria placa).
    for (const p of planos) if (planoAplica(p, { ...v, ajustes: [] })) e.planos.add(p.codigo);
    mapa.set(k, e);
  }
  const ordem = new Map(planos.map((p, i) => [p.codigo, i]));
  return [...mapa.values()].sort((a, b) => b.veiculos - a.veiculos || a.modelo.localeCompare(b.modelo))
    .map((e) => ({ modelo: e.modelo, grupo: e.grupo, veiculos: e.veiculos, tiposCadastro: [...e.tipos], planos: [...e.planos].sort((x, y) => (ordem.get(x) ?? 0) - (ordem.get(y) ?? 0)) }));
}
