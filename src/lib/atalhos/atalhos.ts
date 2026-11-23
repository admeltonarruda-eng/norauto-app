/** Favoritos e telas recentes do usuário — só apresentação, guardados no navegador. Browser-safe. */
import { useSyncExternalStore } from "react";

export const MAX_RECENTES = 6;
const K_FAV = "atalhos:favoritos";
const K_REC = "atalhos:recentes";
const EVT = "atalhos:mudou";

/** Coloca o endereço no topo, sem repetir, limitado a `max`. */
export function adicionarRecente(lista: string[], to: string, max = MAX_RECENTES): string[] {
  return [to, ...lista.filter((x) => x !== to)].slice(0, max);
}
export function alternarFavorito(lista: string[], to: string): string[] {
  return lista.includes(to) ? lista.filter((x) => x !== to) : [...lista, to];
}

function ler(k: string): string[] {
  if (typeof window === "undefined") return [];
  try { const v = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
}
const cache: Record<string, { raw: string | null; val: string[] }> = {};
function snap(k: string): string[] {
  const raw = typeof window === "undefined" ? null : localStorage.getItem(k);
  if (!cache[k] || cache[k].raw !== raw) cache[k] = { raw, val: ler(k) };
  return cache[k].val;
}
function gravar(k: string, v: string[]) { localStorage.setItem(k, JSON.stringify(v)); window.dispatchEvent(new Event(EVT)); }
function sub(cb: () => void) {
  window.addEventListener(EVT, cb); window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
}
const VAZIO: string[] = [];
export function useFavoritos() { return useSyncExternalStore(sub, () => snap(K_FAV), () => VAZIO); }
export function useRecentes() { return useSyncExternalStore(sub, () => snap(K_REC), () => VAZIO); }
export function registrarRecente(to: string) { gravar(K_REC, adicionarRecente(ler(K_REC), to)); }
export function trocarFavorito(to: string) { gravar(K_FAV, alternarFavorito(ler(K_FAV), to)); }
