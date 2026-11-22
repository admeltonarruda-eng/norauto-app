import type { QueryClient } from "@tanstack/react-query";

/** Depois de corrigir/confirmar/desfazer um lançamento: recarrega totais, demonstrativo, avisos e alertas. */
export function atualizarTotaisAbastecimento(qc: QueryClient) {
  for (const k of ["frota-abastecimentos", "abastecimento-ajustes", "abast-alertas", "sugestoes-produto", "aprovacao-posto", "historico-correcao-placas"]) void qc.invalidateQueries({ queryKey: [k] });
}
