import { Lock } from "lucide-react";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";

/** Estados padrão de dados. Ordem de prioridade em `EstadoDados`: sem permissão → erro → carregando → vazio. */
export const LoadingState = Carregando;
export function EmptyState({ texto = "Nenhum registro encontrado.", dica }: { texto?: string; dica?: string }) {
  return dica === undefined ? <EstadoVazio texto={texto} /> : <EstadoVazio texto={texto} dica={dica} />;
}
export function ErrorState({ error, onRetry, titulo }: { error: unknown; onRetry?: () => void; titulo?: string }) {
  return <QueryErrorCard error={error} {...(onRetry ? { onRetry } : {})} {...(titulo ? { title: titulo } : {})} />;
}
export function NoPermissionState({ texto = "Você não tem permissão para ver estas informações.", dica = "Peça ao administrador para revisar o seu perfil." }: { texto?: string; dica?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center">
      <Lock className="h-6 w-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{texto}</p>
      <p className="max-w-md text-xs text-muted-foreground">{dica}</p>
    </div>
  );
}
/** Decide qual estado mostrar; quando há dados, renderiza `children`. Só visual. */
export function EstadoDados({ semPermissao, error, carregando, vazio, onRetry, textoVazio, dicaVazio, children }: {
  semPermissao?: boolean; error?: unknown; carregando?: boolean; vazio?: boolean; onRetry?: () => void;
  textoVazio?: string; dicaVazio?: string; children: React.ReactNode;
}) {
  if (semPermissao) return <NoPermissionState />;
  if (error) return <ErrorState error={error} {...(onRetry ? { onRetry } : {})} />;
  if (carregando) return <LoadingState />;
  if (vazio) return <EmptyState {...(textoVazio ? { texto: textoVazio } : {})} {...(dicaVazio !== undefined ? { dica: dicaVazio } : {})} />;
  return <>{children}</>;
}
