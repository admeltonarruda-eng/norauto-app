// Controle de ASO separado dos treinamentos (browser-safe). Regras de exibição e alerta; nada é gravado aqui.
export type AsoTipo = "admissional" | "periodico" | "retorno" | "mudanca_funcao" | "demissional";
export const ASO_TIPO_LABEL: Record<AsoTipo, string> = {
  admissional: "Admissional", periodico: "Periódico", retorno: "Retorno ao trabalho", mudanca_funcao: "Mudança de função", demissional: "Demissional",
};
export type AsoDoc = { tipo: string; emissao: string | null; validade: string | null; resultado: string | null; aso_tipo?: string | null; restricoes?: string | null; created_at: string };
export type SituacaoAso = "em_dia" | "a_vencer" | "vencido" | "faltando" | "inapto";
export const ASO_SITUACAO_LABEL: Record<SituacaoAso, string> = { em_dia: "Em dia", a_vencer: "A vencer", vencido: "Vencido", faltando: "Sem ASO", inapto: "Inapto" };

/** Agendamento é separado do exame realizado: não concede validade nem aptidão. */
export function agendamentoAso<D extends AsoDoc>(docs: D[]): D | null {
  return docs.filter((d) => d.tipo === "aso_agendado").sort((a, b) => (b.emissao ?? "").localeCompare(a.emissao ?? "") || b.created_at.localeCompare(a.created_at))[0] ?? null;
}

const DIA = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Último ASO do colaborador (mais recente pela emissão, depois pelo registro). */
export function ultimoAso<D extends AsoDoc>(docs: D[]): D | null {
  const l = docs.filter((d) => d.tipo === "aso").sort((a, b) => (b.emissao ?? "").localeCompare(a.emissao ?? "") || b.created_at.localeCompare(a.created_at));
  return l[0] ?? null;
}

/** Situação do ASO: inapto vale mais que a data; a vencer = até 30 dias. */
export function situacaoAso(docs: AsoDoc[], hoje: string, diasAviso = 30): { situacao: SituacaoAso; ultimo: AsoDoc | null; dias: number | null } {
  const u = ultimoAso(docs);
  if (!u) return { situacao: "faltando", ultimo: null, dias: null };
  if (/inapto/i.test(u.resultado ?? "")) return { situacao: "inapto", ultimo: u, dias: null };
  if (!u.validade) return { situacao: "em_dia", ultimo: u, dias: null };
  const dias = Math.round((utc(u.validade) - utc(hoje)) / DIA);
  return { situacao: dias < 0 ? "vencido" : dias <= diasAviso ? "a_vencer" : "em_dia", ultimo: u, dias };
}

/** Itens que vencem em até `diasAviso` dias (hoje incluso), do mais próximo ao mais distante. Vencidos ficam fora. */
export function proximosDoVencimento<T extends { validade: string | null }>(itens: T[], hoje: string, diasAviso = 30): (T & { dias: number })[] {
  return itens
    .filter((i) => i.validade)
    .map((i) => ({ ...i, dias: Math.round((utc(i.validade!) - utc(hoje)) / DIA) }))
    .filter((i) => i.dias >= 0 && i.dias <= diasAviso)
    .sort((a, b) => a.dias - b.dias);
}
