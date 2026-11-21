import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/entrevistas")({
  component: TelaEntrevistas,
  head: () => ({
    meta: [
      { title: "Entrevistas — RH Academy | Norauto" },
      { name: "description", content: "Agenda e parecer de entrevistas de seleção, feedback e desligamento." },
      { property: "og:title", content: "Entrevistas — RH Academy | Norauto" },
      { property: "og:description", content: "Agenda e parecer de entrevistas de seleção, feedback e desligamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaEntrevistas() {
  return <CrudRh cfg={CFG["entrevistas"]!} />;
}
