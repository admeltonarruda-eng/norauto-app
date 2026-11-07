// Custo × receita por veículo e alertas de alocação (browser-safe).
// Receita: valor mensal de referência do contrato dividido pelos veículos vinculados a ele.
// Custo: depreciação mensal (compra − FIPE atual) / meses de uso + combustível do mês.

export const VIDA_UTIL_MESES_PADRAO = 60;

export type VeiculoEco = {
  id: string; contract_id: string | null; ativo: boolean;
  valor_compra: number | null; valor_fipe: number | null; data_compra: string | null;
};

export function mesesEntre(inicio: string, fim: string): number {
  const a = new Date(inicio + "T12:00"), b = new Date(fim + "T12:00");
  return Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()));
}

/** Depreciação mensal. Real quando há compra, FIPE e data; senão estimada pela vida útil padrão. */
export function depreciacaoMensal(v: VeiculoEco, hoje: string): { valor: number; estimada: boolean } {
  const compra = Number(v.valor_compra ?? 0);
  if (!compra) return { valor: 0, estimada: true };
  if (v.valor_fipe && v.data_compra) {
    const perda = Math.max(0, compra - Number(v.valor_fipe));
    return { valor: perda / mesesEntre(v.data_compra, hoje), estimada: false };
  }
  return { valor: compra / VIDA_UTIL_MESES_PADRAO, estimada: true };
}

/** Receita mensal por veículo de cada contrato = mensal do contrato / veículos ativos vinculados. */
export function receitaPorVeiculo(veiculos: VeiculoEco[], mensalPorContrato: Map<string, number>): Map<string, number> {
  const qtd = new Map<string, number>();
  for (const v of veiculos) if (v.ativo && v.contract_id) qtd.set(v.contract_id, (qtd.get(v.contract_id) ?? 0) + 1);
  const out = new Map<string, number>();
  for (const v of veiculos) {
    if (!v.ativo || !v.contract_id) continue;
    const mensal = mensalPorContrato.get(v.contract_id) ?? 0;
    out.set(v.id, mensal / (qtd.get(v.contract_id) ?? 1));
  }
  return out;
}

export type EcoVeiculo = { receita: number; depreciacao: number; combustivel: number; margem: number; estimada: boolean };

export function economiaVeiculo(v: VeiculoEco, hoje: string, receita: number, combustivelMes: number): EcoVeiculo {
  const d = depreciacaoMensal(v, hoje);
  return { receita, depreciacao: d.valor, combustivel: combustivelMes, margem: receita - d.valor - combustivelMes, estimada: d.estimada };
}

export type AlertaFrota = { contract_id: string; previsto: number; alocado: number; falta: number; excesso: number };

/** Contratos com frota abaixo (ou acima) do previsto na frota do contrato. */
export function alertasFrotaPrevista(
  previsto: { contract_id: string; quantidade: number | null }[], veiculos: VeiculoEco[],
): AlertaFrota[] {
  const prev = new Map<string, number>();
  for (const p of previsto) prev.set(p.contract_id, (prev.get(p.contract_id) ?? 0) + Number(p.quantidade ?? 0));
  const out: AlertaFrota[] = [];
  for (const [contract_id, q] of prev) {
    if (!q) continue;
    const alocado = veiculos.filter((v) => v.ativo && v.contract_id === contract_id).length;
    if (alocado !== q) out.push({ contract_id, previsto: q, alocado, falta: Math.max(0, q - alocado), excesso: Math.max(0, alocado - q) });
  }
  return out.sort((a, b) => b.falta - a.falta || b.excesso - a.excesso);
}
