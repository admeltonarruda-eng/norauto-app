/** Arquivos da importação da folha ainda não gravados, guardados no navegador (IndexedDB) para retomar após recarregar. */
export type Pendente = { chave: string; usuario: string; id: number; file: File; status: "erro" | "pronta"; erro?: string; corr?: Record<string, "NRT" | "LOG">; manual?: "NRT" | "LOG"; salvoEm: number };

const DB = "folha-importacao", LOJA = "pendentes";
function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA, { keyPath: "chave" });
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
}
async function tx<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  const db = await abrir();
  return new Promise((ok, falha) => {
    const t = db.transaction(LOJA, modo); const req = f(t.objectStore(LOJA));
    t.oncomplete = () => { ok(req ? req.result : undefined); db.close(); }; t.onerror = () => falha(t.error);
  });
}
export const chavePendente = (usuario: string, id: number) => `${usuario}:${id}`;
export async function listarPendentes(usuario: string): Promise<Pendente[]> {
  const todos = ((await tx("readonly", (s) => s.getAll())) ?? []) as Pendente[];
  return todos.filter((p) => p.usuario === usuario).sort((a, b) => b.id - a.id);
}
export const salvarPendente = (p: Pendente) => tx("readwrite", (s) => s.put(p)).catch(() => undefined);
export const removerPendente = (chave: string) => tx("readwrite", (s) => s.delete(chave)).catch(() => undefined);
