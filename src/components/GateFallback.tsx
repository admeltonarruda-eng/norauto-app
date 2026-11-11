/** Tela neutra enquanto o acesso inicial decide entre login e painel. */
export function GateFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  );
}

/** Mesma tela, com nomes próprios: cada opção da rota usa um componente diferente (exigência da divisão de código). */
export function GatePendingFallback() {
  return <GateFallback />;
}

export function GateErrorFallback() {
  return <GateFallback />;
}
