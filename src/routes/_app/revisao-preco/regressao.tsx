import { createFileRoute } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Regressao } from "@/components/revisao-preco/Regressao";

export const Route = createFileRoute("/_app/revisao-preco/regressao")({
  head: () => ({ meta: [
    { title: "Suíte de regressão — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Casos rotulados rodados contra o motor antes de ativar regras." },
    { property: "og:title", content: "Suíte de regressão — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Casos rotulados rodados contra o motor antes de ativar regras." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PaginaInterna titulo="Suíte de regressão" descricao="Casos rotulados rodados contra o motor antes de ativar regras." icone={FlaskConical}><Regressao /></PaginaInterna>,
});
