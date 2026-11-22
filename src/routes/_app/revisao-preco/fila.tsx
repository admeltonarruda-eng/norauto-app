import { createFileRoute } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { FilaRevisao } from "@/components/revisao-preco/FilaRevisao";

export const Route = createFileRoute("/_app/revisao-preco/fila")({
  head: () => ({ meta: [
    { title: "Fila de revisão — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Abastecimentos aguardando revisão de preço por litro." },
    { property: "og:title", content: "Fila de revisão — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Abastecimentos aguardando revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  return <PaginaInterna titulo="Fila de revisão" descricao="Dentro do padrão a IA aprova sozinha; desvios ficam aqui aguardando intervenção humana." icone={ListChecks}><FilaRevisao /></PaginaInterna>;
}
