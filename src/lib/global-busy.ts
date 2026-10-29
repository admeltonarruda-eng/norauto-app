import { useEffect, useSyncExternalStore } from "react";

// Contador global de operações em andamento (uploads, parsing de planilhas,
// importações em massa). Acionado pelos dialogs de importação e exibido pela
// GlobalLoadingBar — independente de TanStack Query/Router.
let count = 0;
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => count;
const emit = () => listeners.forEach((l) => l());

export function beginGlobalBusy() {
  count += 1;
  emit();
}
export function endGlobalBusy() {
  count = Math.max(0, count - 1);
  emit();
}

/** Mantém o contador global incrementado enquanto `active` for true. */
export function useGlobalBusy(active: boolean) {
  useEffect(() => {
    if (!active) return;
    beginGlobalBusy();
    return () => endGlobalBusy();
  }, [active]);
}

export function useGlobalBusyCount() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
