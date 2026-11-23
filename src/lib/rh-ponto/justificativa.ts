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

// ── Atestado e CID ─────────────────────────────────────────────────────────
/** Base legal exibida no formulário. O CID é dado sensível: só com autorização expressa do colaborador. */
export const BASE_LEGAL_ATESTADO = [
  "Lei 605/1949, art. 6º, §2º e CLT art. 473: a falta por doença é justificada mediante atestado médico.",
  "Resolução CFM 1.658/2002 (alterada pela 1.851/2008), art. 5º: o médico só informa o CID no atestado a pedido ou com autorização expressa do paciente.",
  "LGPD (Lei 13.709/2018), art. 11: dado de saúde é sensível. A empresa não pode exigir o CID e o atestado é válido sem ele.",
];
export const ANEXO_TIPOS = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;
export const ANEXO_MAX_BYTES = 8 * 1024 * 1024;
const CID = /^[A-Z][0-9]{2}(\.[0-9A-Z])?$/;
export type Atestado = { temAnexo: boolean; atestado_data: string; atestado_dias: number | null; cid_codigo: string; cid_autorizado: boolean };
export function validarAtestado(tipo: TipoJustificativa | "", a: Atestado, diaJustificado: string): string[] {
  const e: string[] = [];
  if (tipo !== "atestado") { if (a.cid_codigo) e.push("CID só se informa em atestado médico."); return e; }
  if (!a.temAnexo) e.push("Anexe a foto ou o PDF do atestado.");
  if (!a.atestado_data) e.push("Informe a data do atestado.");
  else if (diaJustificado && a.atestado_data > diaJustificado) e.push("A data do atestado não pode ser depois do dia justificado.");
  if (a.atestado_dias == null || !Number.isInteger(a.atestado_dias) || a.atestado_dias < 0 || a.atestado_dias > 365) e.push("Informe os dias de afastamento (0 a 365).");
  if (a.cid_codigo && !CID.test(a.cid_codigo)) e.push("CID inválido.");
  if (a.cid_codigo && !a.cid_autorizado) e.push("Para informar o CID, marque a sua autorização.");
  return e;
}
/** Linhas do atestado acrescentadas ao conteúdo assinado (o CID entra só como código). */
export function linhasAtestado(a: { atestado_data?: string | null; atestado_dias?: number | null; cid_codigo?: string | null; anexo_sha256?: string | null }) {
  if (!a.atestado_data && !a.anexo_sha256) return "";
  return ["", `Atestado de: ${a.atestado_data ?? "—"} · ${a.atestado_dias ?? "—"} dia(s) de afastamento`, `CID: ${a.cid_codigo ? `${a.cid_codigo} (autorizado pelo colaborador)` : "não informado"}`, `Arquivo do atestado (SHA-256): ${a.anexo_sha256 ?? "—"}`].join("\n");
}
