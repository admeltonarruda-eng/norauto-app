import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { Carregando } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { RegistrarErroRota } from "@/components/RegistrarErroRota";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Fluidez: mantém dados "frescos" por 60s (evita refetch em cada troca
        // de aba/foco), guarda no cache por 10min e não refetch ao focar janela.
        staleTime: 2 * 60_000,
        gcTime: 30 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Query controla o TTL dos dados; router não precisa reter preload próprio.
    defaultPreloadStaleTime: 0,
    // Pré-carrega chunk + loader ao passar o mouse/foco no link — navegação
    // percebida como instantânea sem custo no bundle inicial.
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    // Feedback padrão: esqueleto enquanto carrega e erro com "Tentar de novo" (recarrega os dados da tela).
    defaultPendingComponent: () => <Carregando pagina />,
    defaultErrorComponent: ({ error }) => <div className="p-4 sm:p-6"><RegistrarErroRota error={error} /><QueryErrorCard error={error} onRetry={() => router.invalidate()} /></div>,
  });

  return router;
};
