import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

/** Intervalo da atualização ao vivo das telas abertas. */
export const INTERVALO_AO_VIVO_MS = 2 * 60_000;

/**
 * Telas ao vivo: enquanto a aba está visível, recarrega a cada 2 min só os
 * dados da tela aberta que já passaram do prazo de frescor; ao voltar para a
 * aba, recarrega na hora. Só leitura — não muda nenhuma regra nem gravação.
 */
export function useAoVivo() {
  const qc = useQueryClient();
  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState !== "visible") return;
      void qc.refetchQueries({ type: "active", stale: true });
    };
    const id = window.setInterval(atualizar, INTERVALO_AO_VIVO_MS);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [qc]);
}

export function AoVivo() {
  useAoVivo();
  return null;
}
