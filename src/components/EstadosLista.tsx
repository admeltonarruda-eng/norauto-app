import { Inbox, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de carregamento: linhas cinzas animadas no lugar de tela em branco. Só visual. */
export function Carregando({ linhas = 4, cartao = false, pagina = false }: { linhas?: number; cartao?: boolean; pagina?: boolean }) {
  const corpo = (
    <div role="status" aria-live="polite" aria-label="Carregando" className="space-y-2">
      {pagina && <Skeleton className="mb-4 h-7 w-1/2 max-w-xs" />}
      {Array.from({ length: linhas }).map((_, i) => (
        <Skeleton key={i} className="h-9 w-full" style={{ opacity: 1 - i * 0.15 }} />
      ))}
      <span className="sr-only">Carregando…</span>
    </div>
  );
  if (pagina) return <div className="p-4 sm:p-6 lg:p-8">{corpo}</div>;
  if (cartao) return <Card className="p-4 sm:p-6">{corpo}</Card>;
  return corpo;
}

/** Indicador curto para dentro de linhas de tabela ou campos. */
export function CarregandoInline({ texto = "Carregando…" }: { texto?: string }) {
  return <span className="inline-flex items-center gap-2 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{texto}</span>;
}

/** Estado vazio com orientação do que fazer. */
export function EstadoVazio({ texto, dica = "Se esperava ver registros aqui, confira os filtros e a filial selecionada no topo da tela." }: { texto: string; dica?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center">
      <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{texto}</p>
      {dica && <p className="max-w-md text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}
