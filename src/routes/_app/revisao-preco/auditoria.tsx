import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/auditoria")({
  head: () => ({ meta: [
    { title: "Auditoria — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Trilha de decisões da revisão de preço por litro." },
    { property: "og:title", content: "Auditoria — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Trilha de decisões da revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Auditoria" descricao="Trilha de decisões da revisão de preço por litro." icone={ShieldCheck} />,
});
