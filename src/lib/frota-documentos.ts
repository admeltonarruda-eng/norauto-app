// Controle de documentos dos veículos (laudo de opacidade, cronotacógrafo, CRLV e tipos manuais).
// Regras de validade e situação ficam só aqui (browser-safe) — painel, alertas e exportação usam o mesmo cálculo.

export type SituacaoDocVeiculo = "ok" | "a_vencer" | "vencido" | "faltando" | "sem_validade";

export interface TipoDocVeiculo {
  id: string; nome: string; validade_meses: number | null; aviso_dias: number;
  obrigatorio: boolean; aplica_tipos: string[] | null; referencia?: string | null; ativo: boolean;
}
export interface DocVeiculo {
  id: string; veiculo_id: string; tipo_id: string; numero?: string | null; emissor?: string | null;
  emissao: string | null; validade: string | null; arquivo_path?: string | null; arquivo_nome?: string | null;
  observacoes?: string | null; created_at: string;
}
export interface VeiculoDoc { id: string; placa: string; tipo: string | null; ativo: boolean; filial_id?: string | null; modelo?: string | null }

export interface LinhaDoc {
  veiculo: VeiculoDoc; tipo: TipoDocVeiculo; doc: DocVeiculo | null;
  situacao: SituacaoDocVeiculo; dias: number | null; exigido: boolean;
}

const DAY = 864e5;
const utc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Tipo de veículo sem acento, maiúsculo ("Ônibus" = "ONIBUS"). */
export const normTipoVeiculo = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** O documento se aplica ao veículo? Sem lista de tipos = vale para todos. Veículo sem tipo só entra em documentos gerais. */
export function aplicaAoVeiculo(tipo: Pick<TipoDocVeiculo, "aplica_tipos">, tipoVeiculo: string | null | undefined) {
  const lista = (tipo.aplica_tipos ?? []).map(normTipoVeiculo).filter(Boolean);
  if (!lista.length) return true;
  const t = normTipoVeiculo(tipoVeiculo);
  return !!t && lista.includes(t);
}

export const diasAteValidade = (validade: string, hoje: string) => Math.round((utc(validade) - utc(hoje)) / DAY);

/** Validade sugerida = emissão + meses do tipo (fim de mês ajustado: 31/01 + 1 mês = 28/02 ou 29/02). */
export function validadeSugerida(emissao: string | null | undefined, meses: number | null | undefined): string | null {
  if (!emissao || !meses) return null;
  const y = +emissao.slice(0, 4), m = +emissao.slice(5, 7) - 1, d = +emissao.slice(8, 10);
  const alvo = new Date(Date.UTC(y, m + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Prazos rápidos oferecidos ao registrar um documento e ao cadastrar o tipo. */
export const PRAZOS_VALIDADE_MESES = [6, 12, 24, 36, 60] as const;

/** Prazo em meses inteiros entre emissão e validade (1–120), ou null quando a validade é uma data avulsa. */
export function prazoEmMeses(emissao: string | null | undefined, validade: string | null | undefined): number | null {
  if (!emissao || !validade) return null;
  for (let n = 1; n <= 120; n++) if (validadeSugerida(emissao, n) === validade) return n;
  return null;
}

/** Situação de um documento: vencido (validade < hoje), a vencer (dentro do aviso do tipo), em dia, sem validade, faltando. */
export function situacaoDocumento(doc: Pick<DocVeiculo, "validade"> | null, avisoDias: number, hoje: string): { situacao: SituacaoDocVeiculo; dias: number | null } {
  if (!doc) return { situacao: "faltando", dias: null };
  if (!doc.validade) return { situacao: "sem_validade", dias: null };
  const dias = diasAteValidade(doc.validade, hoje);
  if (dias < 0) return { situacao: "vencido", dias };
  if (dias <= avisoDias) return { situacao: "a_vencer", dias };
  return { situacao: "ok", dias };
}

/** Documento vigente de um veículo × tipo: o de validade mais longa; empate pela emissão e depois pelo registro mais novo. */
export function documentoAtual<T extends DocVeiculo>(docs: T[]): T | null {
  let best: T | null = null;
  const k = (d: T) => `${d.validade ?? "0000-00-00"}|${d.emissao ?? "0000-00-00"}|${d.created_at}`;
  for (const d of docs) if (!best || k(d) > k(best)) best = d;
  return best;
}

/**
 * Painel: uma linha por veículo ativo × tipo ativo que é exigido (obrigatório e aplicável)
 * ou que já tem documento lançado (documentos manuais/opcionais aparecem quando registrados).
 */
export function painelDocumentos(veiculos: VeiculoDoc[], tipos: TipoDocVeiculo[], docs: DocVeiculo[], hoje: string): LinhaDoc[] {
  const porChave = new Map<string, DocVeiculo[]>();
  for (const d of docs) {
    const k = `${d.veiculo_id}|${d.tipo_id}`;
    const l = porChave.get(k);
    if (l) l.push(d); else porChave.set(k, [d]);
  }
  const out: LinhaDoc[] = [];
  for (const v of veiculos) {
    if (!v.ativo) continue;
    for (const t of tipos) {
      const lista = porChave.get(`${v.id}|${t.id}`) ?? [];
      const exigido = t.ativo && t.obrigatorio && aplicaAoVeiculo(t, v.tipo);
      if (!exigido && (!lista.length || !t.ativo)) continue;
      const doc = documentoAtual(lista);
      out.push({ veiculo: v, tipo: t, doc, exigido, ...situacaoDocumento(doc, t.aviso_dias, hoje) });
    }
  }
  return out;
}

export function resumoDocumentos(linhas: LinhaDoc[]) {
  const r = { vencido: 0, a_vencer: 0, faltando: 0, ok: 0, sem_validade: 0, total: linhas.length, conformidade: 100 };
  for (const l of linhas) r[l.situacao]++;
  const exigidas = linhas.filter((l) => l.exigido);
  if (exigidas.length) r.conformidade = Math.round((exigidas.filter((l) => l.situacao === "ok" || l.situacao === "a_vencer" || l.situacao === "sem_validade").length / exigidas.length) * 1000) / 10;
  return r;
}

export const SITUACAO_DOC_LABEL: Record<SituacaoDocVeiculo, string> = {
  vencido: "Vencido", a_vencer: "A vencer", faltando: "Faltando", ok: "Em dia", sem_validade: "Sem validade",
};

/** Régua de avisos 60/30/7: em que marco o documento está (null = fora da régua). Vencido abre chamado ao gestor. */
export type MarcoRegua = "60" | "30" | "7" | "vencido";
export function marcoRegua(dias: number | null): MarcoRegua | null {
  if (dias == null) return null;
  if (dias < 0) return "vencido";
  if (dias <= 7) return "7";
  if (dias <= 30) return "30";
  if (dias <= 60) return "60";
  return null;
}
export const MARCO_REGUA_LABEL: Record<MarcoRegua, string> = { "60": "Aviso 60 dias", "30": "Aviso 30 dias", "7": "Aviso 7 dias", vencido: "Vencido · chamado" };
