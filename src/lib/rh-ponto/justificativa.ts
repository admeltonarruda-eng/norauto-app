// Justificativa de ponto feita pelo colaborador (browser-safe): prazo, validação, conteúdo assinado e etapas.
// Fluxo: colaborador assina → gestor da filial assina e aprova (ou devolve) → RH valida (ou recusa). Não altera ponto nem folha.
export type TipoJustificativa = "marcacao_errada" | "esquecimento" | "falta" | "atestado" | "servico_externo";
export const TIPO_JUSTIFICATIVA_LABEL: Record<TipoJustificativa, string> = {
  marcacao_errada: "Marcação errada", esquecimento: "Esqueci de marcar", falta: "Falta / ausência",
  atestado: "Atestado médico", servico_externo: "Serviço externo",
};
export type StatusJustificativa = "aguardando_gestor" | "devolvida" | "aguardando_rh" | "validada" | "recusada";
export const STATUS_JUSTIFICATIVA_LABEL: Record<StatusJustificativa, string> = {
  aguardando_gestor: "Aguardando gestor", devolvida: "Devolvida pelo gestor", aguardando_rh: "Aguardando RH", validada: "Validada pelo RH", recusada: "Recusada pelo RH",
};
/** Prazo para justificar: até 3 dias depois do dia (hoje incluso). */
export const PRAZO_JUSTIFICATIVA_DIAS = 3;
const utc = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
export function dentroDoPrazo(data: string, hoje: string, prazo = PRAZO_JUSTIFICATIVA_DIAS) {
  const dias = Math.round((utc(hoje) - utc(data)) / 86_400_000);
  return dias >= 0 && dias <= prazo;
}
const HORA = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export type Seg = { inicio: string; fim: string };
/** Tipos em que o horário correto é obrigatório. */
export const PEDE_HORARIO: TipoJustificativa[] = ["marcacao_errada", "esquecimento", "servico_externo"];
export function validarJustificativa(j: { data: string; tipo: TipoJustificativa | ""; horarios: Seg[]; motivo: string }, hoje: string): string[] {
  const e: string[] = [];
  if (!j.data) e.push("Escolha o dia.");
  else if (!dentroDoPrazo(j.data, hoje)) e.push(`Só é possível justificar até ${PRAZO_JUSTIFICATIVA_DIAS} dias depois do dia.`);
  if (!j.tipo) e.push("Escolha o tipo.");
  if (j.tipo && PEDE_HORARIO.includes(j.tipo) && !j.horarios.length) e.push("Informe o horário correto de entrada e saída.");
  if (j.horarios.some((h) => !HORA.test(h.inicio) || !HORA.test(h.fim))) e.push("Horário inválido (use HH:MM).");
  if (j.motivo.trim().length < 10) e.push("Explique o motivo (mín. 10 letras).");
  return e;
}
/** Texto exato que o colaborador assina (o mesmo vai para o gestor e o RH). */
export function conteudoJustificativa(j: { colaborador_id: string; nome: string; data: string; tipo: TipoJustificativa; horarios: Seg[]; motivo: string }) {
  return [`Justificativa de ponto`, `Colaborador: ${j.nome} (${j.colaborador_id})`, `Dia: ${j.data}`, `Tipo: ${TIPO_JUSTIFICATIVA_LABEL[j.tipo]}`,
    `Horário correto: ${j.horarios.length ? j.horarios.map((h) => `${h.inicio}-${h.fim}`).join(" / ") : "—"}`, `Motivo: ${j.motivo.trim()}`].join("\n");
}
