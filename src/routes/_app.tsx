import { createFileRoute, redirect, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { getSessionSafe } from "@/lib/auth-gate";

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  );
}

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // getSession() lê do localStorage instantaneamente e dispara refresh em background.
    // O timeout garante que uma chamada travada não deixe o router pendente
    // (tela branca com barra de carregamento eterna).
    const session = await getSessionSafe();
    if (!session) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  pendingMs: 0,
  pendingComponent: Loading,
  component: Layout,
});

function Layout() {
  // A sessão já foi validada em beforeLoad. Não esperamos papéis nem empresa:
  // a interface abre na hora e esses dados chegam em segundo plano.
  return <AppShell><Outlet /></AppShell>;
}
