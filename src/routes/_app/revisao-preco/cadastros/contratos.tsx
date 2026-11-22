import { createFileRoute } from "@tanstack/react-router";
import { Receipt } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/cadastros/contratos")({
  head: () => ({ meta: [
    { title: "Contratos de preço — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Contratos de preço usados como referência por litro." },
    { property: "og:title", content: "Contratos de preço — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Contratos de preço usados como referência por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Contratos de preço" descricao="Contratos de preço usados como referência por litro." icone={Receipt} />,
});
