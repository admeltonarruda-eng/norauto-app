// Regras dos relatórios executivos da frota (browser-safe).
// A situação comercial vem da base de frota importada (campo "Situação:" nas observações).

export type VeiculoRel = {
  id: string; placa: string; modelo: string | null; tipo: string | null;
  contract_id: string | null; filial_id: string | null; km_atual: number; ativo: boolean; observacoes: string | null;
};

export function campoObs(obs: string | null, campo: string): string | null {
  if (!obs) return null;
  const m = obs.match(new RegExp(`${campo}: ([^;]+)`));
  return m ? m[1].trim() : null;
}

export const situacaoDe = (v: VeiculoRel) => campoObs(v.observacoes, "Situação") ?? (v.contract_id ? "LOCADO" : "SEM SITUAÇÃO");
export const clienteDe = (v: VeiculoRel) => campoObs(v.observacoes, "Cliente");

/** Reserva à disposição = situação RESERVA ou DISPONÍVEL (exceto "disponível para venda"). */
export function ehReservaDisponivel(v: VeiculoRel): boolean {
  if (!v.ativo) return false;
  const s = situacaoDe(v).toUpperCase();
  return s === "RESERVA" || s === "DISPONÍVEL";
}

/** Sem contrato = veículo ativo, não reserva/disponível nem à venda, e sem contrato no sistema. */
export function ehSemContrato(v: VeiculoRel): boolean {
  return v.ativo && !v.contract_id;
}

export function agrupar<T>(itens: T[], chave: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const i of itens) {
    const k = chave(i);
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

export function paraCsv(linhas: (string | number | null)[][]): string {
  return linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
}
