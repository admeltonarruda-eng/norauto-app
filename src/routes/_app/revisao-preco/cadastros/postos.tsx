import { createFileRoute } from "@tanstack/react-router";
import { Building2 } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/cadastros/postos")({
  head: () => ({ meta: [
    { title: "Cadastro de postos — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Postos usados na revisão de preço por litro." },
    { property: "og:title", content: "Cadastro de postos — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Postos usados na revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Cadastro de postos" descricao="Postos usados na revisão de preço por litro." icone={Building2} />,
});
