// Regras de gestão de pneus (browser-safe).
// Sulco mínimo legal: 1,6 mm (Resolução CONTRAN 558/1980). Alerta preventivo para recapagem em 3,0 mm.

export const SULCO_LEGAL = 1.6;
export const SULCO_RECAPAGEM = 3.0;
export const DIAS_INSPECAO = 30;

export type PneuBase = {
  sulco_inicial: number; sulco_atual: number; km_acumulado: number; custo_total: number;
  status: string; vida: number; km_montagem: number | null;
};

export type SituacaoPneu = "critico" | "recapar" | "ok";

export function situacaoPneu(p: Pick<PneuBase, "sulco_atual" | "status">): SituacaoPneu {
  if (p.status === "sucata") return "ok";
  if (p.sulco_atual <= SULCO_LEGAL) return "critico";
  if (p.sulco_atual <= SULCO_RECAPAGEM) return "recapar";
  return "ok";
}

/** Km rodado considerando o trecho atual se montado. */
export function kmRodado(p: PneuBase, kmVeiculoAtual?: number | null): number {
  const atual = p.status === "montado" && p.km_montagem != null && kmVeiculoAtual ? Math.max(0, kmVeiculoAtual - p.km_montagem) : 0;
  return p.km_acumulado + atual;
}

/** Custo por km (CPK). null quando ainda não rodou. */
export function cpk(p: PneuBase, kmVeiculoAtual?: number | null): number | null {
  const km = kmRodado(p, kmVeiculoAtual);
  return km > 0 ? p.custo_total / km : null;
}

/** Projeção de km restante até o sulco de recapagem, pela taxa de desgaste observada. */
export function kmRestante(p: PneuBase, kmVeiculoAtual?: number | null): number | null {
  const km = kmRodado(p, kmVeiculoAtual);
  const gasto = p.sulco_inicial - p.sulco_atual;
  if (km <= 0 || gasto <= 0) return null;
  return Math.max(0, Math.round(((p.sulco_atual - SULCO_RECAPAGEM) * km) / gasto));
}

export const POSICOES = ["DE", "DD", "TEE", "TEI", "TDI", "TDE", "T2EE", "T2EI", "T2DI", "T2DE", "ESTEPE"] as const;
export const POSICAO_LABEL: Record<string, string> = {
  DE: "Dianteiro esquerdo", DD: "Dianteiro direito",
  TEE: "Tração esq. externo", TEI: "Tração esq. interno", TDI: "Tração dir. interno", TDE: "Tração dir. externo",
  T2EE: "2º eixo esq. externo", T2EI: "2º eixo esq. interno", T2DI: "2º eixo dir. interno", T2DE: "2º eixo dir. externo",
  ESTEPE: "Estepe",
};

/** Todo valor lançado em pneu precisa de NF e OC. Retorna a mensagem de erro ou null. */
export function validarDocumentoValor(valor: number, nf: string, oc: string): string | null {
  if (!(valor > 0)) return null;
  if (!nf.trim()) return "Informe o número da NF para lançar o valor.";
  if (!oc.trim()) return "Informe o número da OC para lançar o valor.";
  return null;
}
