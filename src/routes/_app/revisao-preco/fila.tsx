import { createFileRoute } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/fila")({
  head: () => ({ meta: [
    { title: "Fila de revisão — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Abastecimentos aguardando revisão de preço por litro." },
    { property: "og:title", content: "Fila de revisão — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Abastecimentos aguardando revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Fila de revisão" descricao="Abastecimentos aguardando revisão de preço por litro." icone={ListChecks} />,
});
