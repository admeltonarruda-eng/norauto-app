// Regras do plano de manutenção (browser-safe, sem dependências).

/** Identidade exibida; os registros e arquivos originais permanecem intactos. */
export function textoNorauto(texto: string): string {
  return texto.replace(/cattani/gi, "Norauto");
}

export type Condicao = "todos" | "zero_km" | "cambio_mineral" | "cambio_zf" | "acessibilidade" | "cattani";

export type Plano = {
  codigo: string;
  nome: string;
  intervalo_km: number;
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
};

/** O.S. concluída: km de fechamento e os planos executados nela. */
export type OsHistorico = { km_fechamento: number | null; planos: string[]; status: string };

export type SituacaoPlano = "vencido" | "proximo" | "em_dia" | "concluido";

export const TOLERANCIA_PADRAO_KM = 2000;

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

export type Previsao = {
  codigo: string;
  proximoKm: number | null;
  faltamKm: number | null;
  ultimaKm: number | null;
  situacao: SituacaoPlano;
};

/**
 * Próxima execução de um plano.
 * - Única vez (MA): no km do plano, só para veículo 0 km e enquanto não executado.
 * - Recorrente: última execução + intervalo; sem histórico, o próximo múltiplo
 *   do intervalo acima do km de entrada do veículo (75.000, 150.000…).
 */
export function preverPlano(plano: Plano, v: VeiculoManut, historico: OsHistorico[], tolerancia = TOLERANCIA_PADRAO_KM): Previsao {
  const ultimaKm = ultimaExecucao(plano.codigo, historico);
  let proximoKm: number | null;
  if (plano.unica_vez) {
    proximoKm = ultimaKm != null || v.km_inicial >= plano.intervalo_km ? null : plano.intervalo_km;
  } else if (ultimaKm != null) {
    proximoKm = ultimaKm + plano.intervalo_km;
  } else {
    proximoKm = (Math.floor(v.km_inicial / plano.intervalo_km) + 1) * plano.intervalo_km;
  }
  if (proximoKm == null) return { codigo: plano.codigo, proximoKm, faltamKm: null, ultimaKm, situacao: "concluido" };
  const faltamKm = proximoKm - v.km_atual;
  const situacao: SituacaoPlano = faltamKm <= 0 ? "vencido" : faltamKm <= tolerancia ? "proximo" : "em_dia";
  return { codigo: plano.codigo, proximoKm, faltamKm, ultimaKm, situacao };
}

export function preverVeiculo(planos: Plano[], v: VeiculoManut, historico: OsHistorico[], tolerancia = TOLERANCIA_PADRAO_KM): Previsao[] {
  return planos.filter((p) => planoAplica(p, v)).map((p) => preverPlano(p, v, historico, tolerancia));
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
