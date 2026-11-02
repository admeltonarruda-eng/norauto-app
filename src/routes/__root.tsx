import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect } from "react";
import appCss from "../styles.css?url";
import { AuthProvider } from "@/hooks/use-auth";
import { OrganizationProvider } from "@/hooks/use-organization";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { GlobalLoadingBar } from "@/components/GlobalLoadingBar";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Gestão de Medições - Norauto" },
      { name: "description", content: "Plataforma de gestão de medições, rateio, SLA e fluxos de aprovação para contratos de transporte executivo (táxi)." },
      { property: "og:title", content: "Gestão de Medições - Norauto" },
      { name: "twitter:title", content: "Gestão de Medições - Norauto" },
      { property: "og:description", content: "Plataforma de gestão de medições, rateio, SLA e fluxos de aprovação para contratos de transporte executivo (táxi)." },
      { name: "twitter:description", content: "Plataforma de gestão de medições, rateio, SLA e fluxos de aprovação para contratos de transporte executivo (táxi)." },
      { property: "og:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/1a45d44a-a6e8-4145-8033-201dd6553128" },
      { name: "twitter:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/1a45d44a-a6e8-4145-8033-201dd6553128" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="text-center">
        <h1 className="text-7xl font-bold text-primary">404</h1>
        <p className="mt-2 text-muted-foreground">Página não encontrada</p>
        <a href="/" className="mt-4 inline-block text-primary underline">Voltar ao início</a>
      </div>
    </div>
  ),
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function Inner() {
  const router = useRouter();
  const qc = useQueryClient();
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;

      // O gate de rota precisa acompanhar mudanças de identidade, mas não
      // devemos disparar todas as consultas protegidas após encerrar a sessão.
      router.invalidate();
      if (event !== "SIGNED_OUT") qc.invalidateQueries({ refetchType: "active" });
    });
    return () => subscription.unsubscribe();
  }, [router, qc]);
  return (<><GlobalLoadingBar /><Outlet /><Toaster /></>);
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OrganizationProvider>
          <Inner />
        </OrganizationProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
