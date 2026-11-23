// Acidentes e incidentes (NBR 14280): taxas de frequência e gravidade, dias sem acidente. Browser-safe.
export type TipoOcorrencia = "com_afastamento" | "sem_afastamento" | "quase_acidente" | "incidente" | "trajeto" | "doenca";
export const TIPO_OCORRENCIA_LABEL: Record<TipoOcorrencia, string> = {
  com_afastamento: "Acidente com afastamento", sem_afastamento: "Acidente sem afastamento", trajeto: "Acidente de trajeto",
  doenca: "Doença ocupacional", quase_acidente: "Quase acidente", incidente: "Incidente (dano material)",
};
export const STATUS_OCORRENCIA_LABEL = { aberta: "Aberta", investigacao: "Em investigação", encerrada: "Encerrada" } as const;
export type Ocorrencia = { tipo: TipoOcorrencia; ocorrido_em: string; dias_afastado: number; dias_debitados: number };

const ACIDENTE: TipoOcorrencia[] = ["com_afastamento", "sem_afastamento", "doenca"]; // trajeto fica fora das taxas (NBR 14280)

/** TF = acidentes com afastamento × 1.000.000 ÷ HHT; TG = (dias perdidos + debitados) × 1.000.000 ÷ HHT. Sem HHT → null. */
export function taxasSst(ocs: Ocorrencia[], hht: number | null) {
  const comAf = ocs.filter((o) => o.tipo === "com_afastamento").length;
  const acidentes = ocs.filter((o) => ACIDENTE.includes(o.tipo)).length;
  const dias = ocs.filter((o) => ACIDENTE.includes(o.tipo)).reduce((s, o) => s + o.dias_afastado + o.dias_debitados, 0);
  const ok = !!hht && hht > 0;
  return {
    comAfastamento: comAf, acidentes, dias,
    quaseAcidentes: ocs.filter((o) => o.tipo === "quase_acidente" || o.tipo === "incidente").length,
    tf: ok ? Math.round((comAf * 1e6 / hht!) * 100) / 100 : null,
    tfTotal: ok ? Math.round((acidentes * 1e6 / hht!) * 100) / 100 : null,
    tg: ok ? Math.round(dias * 1e6 / hht!) : null,
  };
}

/** Dias desde o último acidente (qualquer acidente; quase acidente e incidente não zeram). null = nenhum registrado. */
export function diasSemAcidente(ocs: Ocorrencia[], hoje: string): number | null {
  const datas = ocs.filter((o) => ACIDENTE.includes(o.tipo) || o.tipo === "trajeto").map((o) => o.ocorrido_em).sort();
  const ult = datas[datas.length - 1];
  if (!ult) return null;
  return Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${ult}T12:00:00Z`)) / 86400000);
}
