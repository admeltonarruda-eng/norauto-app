import { createFileRoute } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/regras")({
  head: () => ({ meta: [
    { title: "Regras e limites — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Configuração de regras e limites da revisão de preço por litro." },
    { property: "og:title", content: "Regras e limites — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Configuração de regras e limites da revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Regras e limites" descricao="Configuração de regras e limites da revisão de preço por litro." icone={Settings2} />,
});
