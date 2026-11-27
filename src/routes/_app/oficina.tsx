import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { PortalOficina, portalOficinaQuery } from "@/components/manutencao/PortalOficina";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando } from "@/components/EstadosLista";
import { getSessionSafe } from "@/lib/auth-gate";

export const Route = createFileRoute("/_app/oficina")({
  loader: async ({ context }) => {
    const session = await getSessionSafe();
    if (!session) throw new Error("Entre na sua conta para acessar o Portal da Oficina.");
    return context.queryClient.ensureQueryData(portalOficinaQuery(session.user.id));
  },
  component: PortalOficina,
  pendingComponent: OficinaCarregando,
  errorComponent: OficinaErro,
  head: () => ({ meta: [
    { title: "Portal da Oficina | Norauto" },
    { name: "description", content: "Serviços atribuídos, evidências antes e depois, assinaturas oficiais e validação da oficina Norauto." },
    { property: "og:title", content: "Portal da Oficina | Norauto" },
    { property: "og:description", content: "Execução e conferência rastreável dos serviços de manutenção e lavagem da frota." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});
function OficinaCarregando() { return <Carregando pagina />; }
function OficinaErro({ error, reset }: ErrorComponentProps) { return <div className="p-4"><QueryErrorCard error={error} onRetry={reset} /></div>; }