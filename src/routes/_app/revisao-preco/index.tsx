import { createFileRoute } from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { PainelIndicadores } from "@/components/revisao-preco/PainelIndicadores";

export const Route = createFileRoute("/_app/revisao-preco/")({
  head: () => ({ meta: [
    { title: "Painel de indicadores — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Indicadores da revisão de preço por litro." },
    { property: "og:title", content: "Painel de indicadores — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Indicadores da revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PaginaInterna titulo="Painel de indicadores" descricao="Indicadores da revisão de preço por litro." icone={LayoutDashboard}><PainelIndicadores /></PaginaInterna>,
});
