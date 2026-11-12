// Agrupa as O.S. por contrato (contrato gravado na abertura da O.S.) para a tela e os relatórios.
// Browser-safe: sem acesso a banco.

export const EM_ANDAMENTO = ["aberta", "em_execucao"] as const;

export type OsContratoIn = {
  id: string; numero: number; status: string; tipo: string; aberta_em: string;
  contract_id?: string | null; veiculo_id: string;
};
export type ContratoRef = { id: string; contratada: string | null; numero_contrato: string | null; cnpj: string | null };

export type GrupoContrato<T> = {
  contractId: string | null;
  nome: string;
  numero: string | null;
  cnpj: string | null;
  ordens: T[];
  preventivas: number;
  corretivas: number;
  /** Maior número de dias em aberto entre as O.S. do grupo. */
  maisAntigaDias: number;
};

/** Dias corridos desde a abertura (nunca negativo). */
export function diasEmAberto(abertaEm: string, hoje: Date = new Date()): number {
  const ini = new Date(abertaEm);
  const d = Math.floor((Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - Date.UTC(ini.getFullYear(), ini.getMonth(), ini.getDate())) / 86400000);
  return Math.max(0, d);
}

export function emAndamento(status: string): boolean {
  return (EM_ANDAMENTO as readonly string[]).includes(status);
}

/**
 * Agrupa por contrato. Contratos em ordem alfabética do cliente; "Sem contrato" por último.
 * Dentro do grupo, a O.S. mais antiga primeiro.
 */
export function agruparOsPorContrato<T extends OsContratoIn>(ordens: T[], contratos: ContratoRef[], hoje: Date = new Date()): GrupoContrato<T>[] {
  const cMap = new Map(contratos.map((c) => [c.id, c]));
  const grupos = new Map<string, GrupoContrato<T>>();
  for (const o of ordens) {
    const c = o.contract_id ? cMap.get(o.contract_id) : undefined;
    const key = c ? c.id : "";
    let g = grupos.get(key);
    if (!g) {
      g = { contractId: c?.id ?? null, nome: c?.contratada?.trim() || (c ? "Contrato sem nome" : "Sem contrato"), numero: c?.numero_contrato ?? null, cnpj: c?.cnpj ?? null,
        ordens: [], preventivas: 0, corretivas: 0, maisAntigaDias: 0 };
      grupos.set(key, g);
    }
    g.ordens.push(o);
    if (o.tipo === "corretiva") g.corretivas++; else g.preventivas++;
    g.maisAntigaDias = Math.max(g.maisAntigaDias, diasEmAberto(o.aberta_em, hoje));
  }
  const lista = [...grupos.values()];
  for (const g of lista) g.ordens.sort((a, b) => a.aberta_em.localeCompare(b.aberta_em) || a.numero - b.numero);
  return lista.sort((a, b) => (a.contractId ? 0 : 1) - (b.contractId ? 0 : 1) || a.nome.localeCompare(b.nome, "pt-BR") || (a.numero ?? "").localeCompare(b.numero ?? ""));
}
