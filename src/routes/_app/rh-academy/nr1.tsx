import { createFileRoute } from "@tanstack/react-router";
import { CrudRh } from "@/components/rh-academy/CrudRh";
import { CFG } from "@/components/rh-academy/configs";

export const Route = createFileRoute("/_app/rh-academy/nr1")({
  component: TelaNr1,
  head: () => ({
    meta: [
      { title: "NR-1 — RH Academy | Norauto" },
      { name: "description", content: "Riscos psicossociais e GRO conforme a NR-1: perigo, nível, medida de controle e prazo." },
      { property: "og:title", content: "NR-1 — RH Academy | Norauto" },
      { property: "og:description", content: "Riscos psicossociais e GRO conforme a NR-1: perigo, nível, medida de controle e prazo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaNr1() {
  return <CrudRh cfg={CFG["nr1"]!} />;
}
