import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { registrarErro } from "@/lib/registro-erro";

/** Boundary por área: se esta parte quebrar, só ela mostra o aviso — menu e resto da tela continuam. */
export class AreaSegura extends Component<{ area: string; chave?: string; children: ReactNode }, { erro: Error | null; chave?: string }> {
  override state: { erro: Error | null; chave?: string } = { erro: null };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  static getDerivedStateFromProps(p: { chave?: string }, s: { erro: Error | null; chave?: string }) {
    return p.chave !== s.chave ? { erro: null, chave: p.chave } : null; // mudou de tela: tenta de novo
  }
  override componentDidCatch(erro: Error, info: ErrorInfo) { registrarErro(this.props.area, erro, info.componentStack ?? undefined); }
  override render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="p-4 sm:p-6">
        <Card role="alert" className="flex flex-col items-start gap-3 border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Esta parte da tela não pôde ser exibida</div>
            <div className="text-xs text-muted-foreground">O problema foi registrado para a equipe técnica. O restante do sistema continua funcionando.</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => this.setState({ erro: null })}><RefreshCw className="mr-2 h-3.5 w-3.5" />Tentar de novo</Button>
        </Card>
      </div>
    );
  }
}
