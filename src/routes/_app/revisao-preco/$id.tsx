import { createFileRoute } from "@tanstack/react-router";
import { SearchCheck } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/$id")({
  head: () => ({ meta: [
    { title: "Detalhe do abastecimento — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Abastecimento com a explicação da IA sobre o preço por litro." },
    { property: "og:title", content: "Detalhe do abastecimento — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Abastecimento com a explicação da IA sobre o preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Detalhe do abastecimento" descricao="Abastecimento com a explicação da IA sobre o preço por litro." icone={SearchCheck} />,
});
