import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/pdi")({
  component: TelaPdi,
  head: () => ({
    meta: [
      { title: "PDI — RH Academy | Norauto" },
      { name: "description", content: "Plano de desenvolvimento individual por colaborador." },
      { property: "og:title", content: "PDI — RH Academy | Norauto" },
      { property: "og:description", content: "Plano de desenvolvimento individual por colaborador." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaPdi() {
  return <CrudRh cfg={CFG["pdi"]!} />;
}
