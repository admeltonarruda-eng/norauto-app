import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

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
  });

  return router;
};
