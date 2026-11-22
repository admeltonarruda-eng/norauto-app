import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";
import { FolhaCargos } from "@/components/rh-academy/FolhaCargos";

export const Route = createFileRoute("/_app/rh-academy/cargos")({
  component: TelaCargos,
  head: () => ({
    meta: [
      { title: "Cargos e salários — RH Academy | Norauto" },
      { name: "description", content: "Cargos, CBO e faixas salariais por nível." },
      { property: "og:title", content: "Cargos e salários — RH Academy | Norauto" },
      { property: "og:description", content: "Cargos, CBO e faixas salariais por nível." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaCargos() {
  return <div className="space-y-6"><CrudRh cfg={CFG["cargos"]!} /><FolhaCargos /></div>;
}
