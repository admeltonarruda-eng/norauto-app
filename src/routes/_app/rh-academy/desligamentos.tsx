import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/desligamentos")({
  component: TelaDesligamentos,
  head: () => ({
    meta: [
      { title: "Desligamentos — RH Academy | Norauto" },
      { name: "description", content: "Desligamentos por tipo, com entrevista de saída." },
      { property: "og:title", content: "Desligamentos — RH Academy | Norauto" },
      { property: "og:description", content: "Desligamentos por tipo, com entrevista de saída." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaDesligamentos() {
  return <CrudRh cfg={CFG["desligamentos"]!} />;
}
