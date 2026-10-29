import { Link, useRouter } from "@tanstack/react-router";
import { AlertTriangle, RefreshCw, FileQuestion, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/**
 * Boundary padrão para rotas autenticadas. Cobre o caso comum:
 * - loader/query falhou (rede, RLS, view inexistente);
 * - sessão expirou em background;
 * - row solicitado sumiu (delete concorrente).
 *
 * Por que existe: o TanStack exige errorComponent/notFoundComponent em toda
 * rota com loader/query. Sem isso, qualquer throw vira tela branca via
 * defaultErrorComponent — não dá pra recuperar, nem dá pra entender o erro.
 *
 * O botão "Tentar novamente" chama router.invalidate(), NÃO só reset(). O
 * reset() limpa a boundary mas mantém os queries marcados como error, e o
 * loader não roda de novo — o usuário fica preso. invalidate() força re-fetch.
 */
export function RouteError({
  error,
  reset,
  title = "Não foi possível carregar esta página",
}: {
  error: unknown;
  reset?: () => void;
  title?: string;
}) {
  const router = useRouter();
  // Mensagem do Supabase costuma vir com "JWT expired" / "permission denied"
  // — repassamos pro usuário para que ele saiba se precisa relogar ou pedir acesso.
  const msg = error instanceof Error ? error.message : "Erro desconhecido";

  return (
    <div className="p-6">
      <Card className="p-6 max-w-2xl mx-auto border-destructive/30">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-lg">{title}</h2>
            <p className="text-sm text-muted-foreground mt-1 break-words">{msg}</p>
            <div className="flex gap-2 mt-4">
              <Button
                size="sm"
                onClick={() => {
                  reset?.();
                  router.invalidate();
                }}
              >
                <RefreshCw className="h-4 w-4 mr-1" /> Tentar novamente
              </Button>
              <Button size="sm" variant="outline" onClick={() => router.history.back()}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function RouteNotFound({
  title = "Registro não encontrado",
  backTo,
  backLabel = "Voltar à lista",
}: {
  title?: string;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <div className="p-6">
      <Card className="p-8 max-w-xl mx-auto text-center">
        <FileQuestion className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
        <h2 className="font-semibold text-lg">{title}</h2>
        <p className="text-sm text-muted-foreground mt-1">
          O item pode ter sido removido ou você não tem mais permissão para acessá-lo.
        </p>
        {backTo && (
          <Button asChild size="sm" className="mt-4">
            <Link to={backTo}>
              <ArrowLeft className="h-4 w-4 mr-1" /> {backLabel}
            </Link>
          </Button>
        )}
      </Card>
    </div>
  );
}
