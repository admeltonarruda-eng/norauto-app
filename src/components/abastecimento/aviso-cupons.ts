/** Falhas parciais nunca recebem aviso de sucesso completo. */
export function tipoAvisoCupons(falhas: number): "warning" | "success" {
  return falhas > 0 ? "warning" : "success";
}