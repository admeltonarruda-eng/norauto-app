import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/recrutamento")({
  component: TelaRecrutamento,
  head: () => ({
    meta: [
      { title: "Recrutamento — RH Academy | Norauto" },
      { name: "description", content: "Vagas abertas por filial e contrato, com motivo e requisitos." },
      { property: "og:title", content: "Recrutamento — RH Academy | Norauto" },
      { property: "og:description", content: "Vagas abertas por filial e contrato, com motivo e requisitos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaRecrutamento() {
  return <CrudRh cfg={CFG["recrutamento"]!} />;
}
