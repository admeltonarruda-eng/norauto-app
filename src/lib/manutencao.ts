// Regras do plano de manutenção (browser-safe, sem dependências).

/** Identidade exibida; os registros e arquivos originais permanecem intactos. */
export function textoNorauto(texto: string): string {
  return texto.replace(/cattani/gi, "Norauto");
}

export type Condicao = "todos" | "zero_km" | "cambio_mineral" | "cambio_zf" | "acessibilidade" | "cattani";

export type Plano = {
  codigo: string;
  nome: string;
  intervalo_km: number | null;
  intervalo_meses: number | null;
  unica_vez: boolean;
  condicao: Condicao;
  abre_junto_com: string | null;
  ativo: boolean;
};

export type VeiculoManut = {
  km_inicial: number;
  km_atual: number;
  zero_km: boolean;
  cambio: "mineral" | "zf" | "outro";
  acessibilidade: boolean;
  padrao_cattani: boolean;
  /** Entrada na frota (AAAA-MM-DD); base do cálculo por tempo quando não há histórico. */
  data_entrada?: string | null;
  /** Prazo por tempo escolhido para o veículo (6 ou 12 meses); vale para todo plano recorrente, junto com o km do plano. */
  intervalo_meses?: number | null;
};

/** O.S. concluída: km de fechamento, data de conclusão e os planos executados nela. */
export type OsHistorico = { km_fechamento: number | null; concluida_em?: string | null; planos: string[]; status: string };

export type SituacaoPlano = "vencido" | "proximo" | "em_dia" | "concluido";

export const TOLERANCIA_PADRAO_KM = 2000;
export const TOLERANCIA_PADRAO_DIAS = 30;

export function planoAplica(plano: Plano, v: VeiculoManut): boolean {
  if (!plano.ativo) return false;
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
  // Prazo do veículo (6/12 meses) vale para planos recorrentes; senão usa o prazo do próprio plano.
  const meses = !plano.unica_vez && v.intervalo_meses ? v.intervalo_meses : plano.intervalo_meses;
  if (meses != null && !(plano.unica_vez && ultimaData != null)) {
    const base = ultimaData ?? v.data_entrada ?? null;
    if (base) {
      proximaData = addMeses(base, meses);
      faltamDias = diffDias(hoje, proximaData);
      sitTempo = faltamDias <= 0 ? "vencido" : faltamDias <= TOLERANCIA_PADRAO_DIAS ? "proximo" : "em_dia";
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
  vencido: "Vencido", proximo: "Próximo", em_dia: "Em dia", concluido: "Concluído",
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
  const texto = partes.join(" ou ");
  return p.unica_vez ? `Uma vez: ${texto}` : `A cada ${texto}`;
}
