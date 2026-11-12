// Trabalho que precisa continuar depois da resposta (robôs chamados pelo agendador, que desiste após poucos segundos).
// O servidor guarda o contexto da requisição; `emSegundoPlano` estende a execução com waitUntil quando existe.
import { AsyncLocalStorage } from "node:async_hooks";

type Ctx = { waitUntil?: (p: Promise<unknown>) => void };
const store = new AsyncLocalStorage<Ctx>();

export const comContexto = <T>(ctx: unknown, fn: () => T): T => store.run((ctx ?? {}) as Ctx, fn);

/** Agenda a promessa para continuar após a resposta. Retorna false se não houver como (o chamador deve aguardar). */
export function emSegundoPlano(p: Promise<unknown>): boolean {
  const ctx = store.getStore();
  if (!ctx?.waitUntil) return false;
  ctx.waitUntil(p.catch((e) => console.error("segundo plano", e)));
  return true;
}
