import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/metas")({
  component: TelaMetas,
  head: () => ({
    meta: [
      { title: "Metas — RH Academy | Norauto" },
      { name: "description", content: "Metas individuais com alvo, realizado e peso." },
      { property: "og:title", content: "Metas — RH Academy | Norauto" },
      { property: "og:description", content: "Metas individuais com alvo, realizado e peso." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaMetas() {
  return <CrudRh cfg={CFG["metas"]!} />;
}
