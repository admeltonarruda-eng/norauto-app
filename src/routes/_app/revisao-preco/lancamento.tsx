import { createFileRoute } from "@tanstack/react-router";
import { Fuel } from "lucide-react";
import { EmConstrucao } from "@/components/revisao-preco/EmConstrucao";

export const Route = createFileRoute("/_app/revisao-preco/lancamento")({
  head: () => ({ meta: [
    { title: "Lançamento de abastecimento — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Registro de abastecimentos para revisão de preço por litro." },
    { property: "og:title", content: "Lançamento de abastecimento — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Registro de abastecimentos para revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <EmConstrucao titulo="Lançamento de abastecimento" descricao="Registro de abastecimentos para revisão de preço por litro." icone={Fuel} />,
});
