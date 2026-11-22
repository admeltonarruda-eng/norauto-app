import { createFileRoute } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/cadastros/motoristas")({
  head: () => ({ meta: [
    { title: "Cadastro de motoristas — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Motoristas usados na revisão de preço por litro." },
    { property: "og:title", content: "Cadastro de motoristas — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Motoristas usados na revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Cadastro de motoristas" descricao="Motoristas usados na revisão de preço por litro." icone={Users} />,
});
