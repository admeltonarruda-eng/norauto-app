import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/selecao")({
  component: TelaSelecao,
  head: () => ({
    meta: [
      { title: "Seleção — RH Academy | Norauto" },
      { name: "description", content: "Candidatos por vaga e etapa do processo seletivo." },
      { property: "og:title", content: "Seleção — RH Academy | Norauto" },
      { property: "og:description", content: "Candidatos por vaga e etapa do processo seletivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaSelecao() {
  return <CrudRh cfg={CFG["selecao"]!} />;
}
