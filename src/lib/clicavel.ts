import type { KeyboardEvent } from "react";

/** Torna um elemento clicável feito à mão acessível por teclado (Enter/Espaço), sem mudar a ação. */
export function clicavel(acao: () => void) {
  return {
    role: "button" as const,
    tabIndex: 0,
    onClick: acao,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); acao(); }
    },
  };
}
