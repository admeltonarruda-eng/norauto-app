import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/pesquisas")({
  component: TelaPesquisas,
  head: () => ({
    meta: [
      { title: "Pesquisas — RH Academy | Norauto" },
      { name: "description", content: "Pesquisas de clima, engajamento e eNPS." },
      { property: "og:title", content: "Pesquisas — RH Academy | Norauto" },
      { property: "og:description", content: "Pesquisas de clima, engajamento e eNPS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaPesquisas() {
  return <CrudRh cfg={CFG["pesquisas"]!} />;
}
