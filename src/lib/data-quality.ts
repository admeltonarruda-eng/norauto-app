/** Divergências de cadastro entre contratos e frentes de faturamento. Browser-safe e testável. */

export interface DQContract { id: string; numero_contrato: string; contratada: string; cnpj?: string | null; data_inicio: string; data_vencimento: string; prazo_indeterminado?: boolean | null; valor_contratual?: number | null }
export interface DQFront { id: string; contract_id: string; nome: string; cnpj?: string | null; codigo_sistema?: string | null; numero_contrato_ref?: string | null; data_inicio?: string | null; data_termino?: string | null; valor_contratual?: number | null; responsavel?: string | null; observacoes?: string | null }

export interface Divergencia { contract_id: string; front_id?: string; empresa: string; tipo: string; detalhe: string; severidade: "alta" | "media" | "baixa" }

const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const raiz = (s?: string | null) => digits(s).slice(0, 8);

export function validaCnpj(cnpj?: string | null): boolean {
  const c = digits(cnpj);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((acc, wi, i) => acc + Number(c[i]) * wi, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export function divergencias(contracts: DQContract[], fronts: DQFront[]): Divergencia[] {
  const out: Divergencia[] = [];
  const byId = new Map(contracts.map((c) => [c.id, c]));
  for (const c of contracts) {
    if (!c.cnpj) out.push({ contract_id: c.id, empresa: c.contratada, tipo: "CNPJ ausente", detalhe: `Contrato ${c.numero_contrato} sem CNPJ`, severidade: "media" });
    else if (!validaCnpj(c.cnpj)) out.push({ contract_id: c.id, empresa: c.contratada, tipo: "CNPJ inválido", detalhe: `${c.cnpj} não passa na verificação dos dígitos`, severidade: "alta" });
    if (!c.prazo_indeterminado && c.data_vencimento < c.data_inicio) out.push({ contract_id: c.id, empresa: c.contratada, tipo: "Datas inconsistentes", detalhe: "Término anterior ao início", severidade: "alta" });
    if (!fronts.some((f) => f.contract_id === c.id)) out.push({ contract_id: c.id, empresa: c.contratada, tipo: "Sem frente de faturamento", detalhe: "Contrato sem dados de faturamento (corte, NF, vencimento)", severidade: "baixa" });
  }
  for (const f of fronts) {
    const c = byId.get(f.contract_id);
    if (!c) continue;
    if (f.cnpj && !validaCnpj(f.cnpj)) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "CNPJ inválido", detalhe: `${f.cnpj} não passa na verificação dos dígitos`, severidade: "alta" });
    else if (f.cnpj && c.cnpj && raiz(f.cnpj) !== raiz(c.cnpj)) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "CNPJ divergente", detalhe: `Frente ${f.cnpj} × contrato ${c.cnpj}`, severidade: "alta" });
    const cod = `${f.codigo_sistema ?? ""} ${f.numero_contrato_ref ?? ""}`.toUpperCase();
    if (cod.includes("AJUSTAR")) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "Código a ajustar", detalhe: `Código no sistema: "${f.codigo_sistema}"`, severidade: "media" });
    if (f.data_inicio && f.data_termino && f.data_termino < f.data_inicio) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "Datas inconsistentes", detalhe: "Término da frente anterior ao início", severidade: "alta" });
    if (f.observacoes?.includes("1930")) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "Data impossível na planilha", detalhe: f.observacoes, severidade: "media" });
    if (!f.responsavel) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "Sem responsável", detalhe: "Frente sem responsável pelo faturamento", severidade: "baixa" });
    if (f.valor_contratual == null) out.push({ contract_id: c.id, front_id: f.id, empresa: f.nome, tipo: "Sem valor", detalhe: "Frente sem valor mensal de referência", severidade: "baixa" });
  }
  const peso = { alta: 0, media: 1, baixa: 2 } as const;
  return out.sort((a, b) => peso[a.severidade] - peso[b.severidade] || a.empresa.localeCompare(b.empresa));
}
