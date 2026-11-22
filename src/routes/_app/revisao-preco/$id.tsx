import { createFileRoute } from "@tanstack/react-router";
import { SearchCheck } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { DetalheRevisao } from "@/components/revisao-preco/DetalheRevisao";

export const Route = createFileRoute("/_app/revisao-preco/$id")({
  head: () => ({ meta: [
    { title: "Detalhe do abastecimento — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Abastecimento com a explicação da IA sobre o preço por litro." },
    { property: "og:title", content: "Detalhe do abastecimento — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Abastecimento com a explicação da IA sobre o preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  return <PaginaInterna titulo="Detalhe do abastecimento" descricao="Dados, achados da IA, históricos e decisão." icone={SearchCheck}><DetalheRevisao id={Route.useParams().id} /></PaginaInterna>;
}
