/** Tela neutra enquanto o acesso inicial decide entre login e painel. */
export function GateFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  );
}
