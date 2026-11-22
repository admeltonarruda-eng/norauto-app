import { createFileRoute } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/cadastros/veiculos")({
  head: () => ({ meta: [
    { title: "Cadastro de veículos — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Veículos usados na revisão de preço por litro." },
    { property: "og:title", content: "Cadastro de veículos — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Veículos usados na revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Cadastro de veículos" descricao="Veículos usados na revisão de preço por litro." icone={Truck} />,
});
