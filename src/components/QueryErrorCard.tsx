import { AlertTriangle, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { mensagemAmigavel } from "@/lib/erro-amigavel";

function friendly(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (/permission denied|row-level security|42501/i.test(msg)) return "Você não tem permissão para ver estes dados. Peça ao administrador para revisar o seu perfil.";
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  return msg ? mensagemAmigavel(msg) : "Erro inesperado ao carregar.";
}

/** Erro visível com botão de tentar de novo, em vez de tela vazia. */
export function QueryErrorCard({ error, onRetry, title = "Não foi possível carregar" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <Card role="alert" className="flex flex-col items-start gap-3 border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
      <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground">{friendly(error)}</div>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-2 h-3.5 w-3.5" />Tentar de novo</Button>
      )}
    </Card>
  );
}
