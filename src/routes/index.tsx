import { createFileRoute, redirect } from "@tanstack/react-router";
import { getSessionSafe } from "@/lib/auth-gate";

function GateFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  );
}

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Início | Gestão de Medições Norauto" },
    { name: "description", content: "Acesso aos painéis de contratos e medições da Gestão Norauto." },
    { property: "og:title", content: "Início | Gestão de Medições Norauto" },
    { property: "og:description", content: "Acesso aos painéis de contratos e medições da Gestão Norauto." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  // ssr: false → o gate roda apenas no cliente, onde a sessão Supabase existe
  // em localStorage. Sem isso, o SSR sempre vê "sem sessão" e manda pra /login.
  ssr: false,
  beforeLoad: async () => {
    // getSession() (local) com timeout: getUser() faz rede e, quando trava,
    // o router fica pendente para sempre → tela branca.
    const session = await getSessionSafe();
    if (session) throw redirect({ to: "/dashboard" });
    throw redirect({ to: "/login" });
  },
  pendingMs: 0,
  pendingComponent: GateFallback,
  errorComponent: GateFallback,
  component: GateFallback,
});
