import { createFileRoute } from "@tanstack/react-router";
import { Esteira } from "@/components/manutencao/Esteira";

export const Route = createFileRoute("/_app/manutencao/esteira")({
  component: Esteira,
  head: () => ({
    meta: [
      { title: "Esteira de manutenção | Norauto" },
      { name: "description", content: "Acompanhe as solicitações de manutenção por etapa: solicitada, agendada, em manutenção, cotação, aguardando peça e concluída." },
      { property: "og:title", content: "Esteira de manutenção | Norauto" },
      { property: "og:description", content: "Kanban das solicitações de manutenção feitas pelo QR code de cada veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
