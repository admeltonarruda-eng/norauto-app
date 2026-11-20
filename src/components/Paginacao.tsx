import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

/** Paginação só de exibição: recebe a lista já buscada e devolve a página atual (memoizada). */
export function usePaginacao<T>(lista: readonly T[], porPagina = 50) {
  const [pagina, setPagina] = useState(1);
  const total = lista.length;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  useEffect(() => { if (pagina > paginas) setPagina(1); }, [paginas, pagina]);
  const itens = useMemo(() => lista.slice((pagina - 1) * porPagina, pagina * porPagina), [lista, pagina, porPagina]);
  return { itens, pagina, paginas, total, porPagina, setPagina };
}

export function Paginacao({ pagina, paginas, total, porPagina, setPagina }: ReturnType<typeof usePaginacao<unknown>>) {
  if (total <= porPagina) return null;
  const de = (pagina - 1) * porPagina + 1;
  const ate = Math.min(total, pagina * porPagina);
  return (
    <div className="flex items-center justify-between gap-2 py-2 text-xs text-muted-foreground">
      <span>{de}–{ate} de {total.toLocaleString("pt-BR")}</span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
        <span className="px-2">{pagina} / {paginas}</span>
        <Button size="sm" variant="outline" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</Button>
      </div>
    </div>
  );
}
