import { codigoItemValido, compararCodigoItem } from "./bm-padrao";

/** Versão do contrato a que pertence a linha do QQP: "10" = contrato original; "20.10" = 2º aditivo. */
export function versaoDoItem(linha: string | null | undefined): { tipo: "original" | "aditivo" | "fora_padrao"; aditivo: number | null } {
  if (!codigoItemValido(linha)) return { tipo: "fora_padrao", aditivo: null };
  const l = linha!.trim();
  if (!l.includes(".")) return { tipo: "original", aditivo: null };
  return { tipo: "aditivo", aditivo: Number(l.split(".")[0]) / 10 };
}
export { compararCodigoItem };
