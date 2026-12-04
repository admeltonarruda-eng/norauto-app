/** Estado síncrono: React state sozinho não impede dois eventos no mesmo frame. */
export class TravaFluxo {
  private geracao = 0;
  ocupado = false;
  iniciar(): number | null {
    if (this.ocupado) return null;
    this.ocupado = true;
    return ++this.geracao;
  }
  atual(token: number) { return token === this.geracao; }
  finalizar(token: number) { if (this.atual(token)) this.ocupado = false; }
  cancelar() { this.geracao++; this.ocupado = false; }
}
export const LIMITE_ITENS = 1000;
export function respostaImportacao(data: unknown): { fatura_id: string; inseridos: number; alertas: number } {
  if (!data || typeof data !== "object") throw new Error("Resposta inválida da importação.");
  const r = data as Record<string, unknown>;
  if (typeof r.fatura_id !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(r.fatura_id)
    || !Number.isSafeInteger(r.inseridos) || Number(r.inseridos) < 0
    || !Number.isSafeInteger(r.alertas) || Number(r.alertas) < 0) throw new Error("Resposta inválida da importação.");
  return r as { fatura_id: string; inseridos: number; alertas: number };
}
/** Só erros SQL identificáveis confirmam rejeição; transporte/timeout pode ter ocorrido após commit. */
export function rejeicaoConfirmada(error: { code?: string }) {
  return /^(22[\dA-Z]{3}|23[\dA-Z]{3}|42501|P0001)$/.test(error.code ?? "");
}
