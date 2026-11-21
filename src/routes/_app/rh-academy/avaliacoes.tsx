import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/avaliacoes")({
  component: TelaAvaliacoes,
  head: () => ({
    meta: [
      { title: "Avaliações — RH Academy | Norauto" },
      { name: "description", content: "Avaliações por ciclo com notas de desempenho e potencial." },
      { property: "og:title", content: "Avaliações — RH Academy | Norauto" },
      { property: "og:description", content: "Avaliações por ciclo com notas de desempenho e potencial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaAvaliacoes() {
  return <CrudRh cfg={CFG["avaliacoes"]!} />;
}
